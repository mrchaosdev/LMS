//! Rút và chuyển lớp. Điều phối viên của lớp hoặc quản trị, không làm cho chính mình.
//! Khóa theo thứ tự đơn, lớp, chỗ, ghi danh.
use serde_json::json;
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{
    StoreError, audit, evidence,
    staff::{self, Role},
};

/// Khóa mọi thứ liên quan và kiểm: có quyền, lớp chưa hủy, chưa rút, chưa công bố. Trả lớp hiện tại.
async fn lock(
    db: &mut PgConnection,
    actor: Uuid,
    enrollment_id: Uuid,
    target: Option<Uuid>,
) -> Result<Uuid, StoreError> {
    sqlx::query(
        "select o.id from orders o join seats s on s.order_id = o.id where s.enrollment_id = $1 for update of o",
    )
    .bind(enrollment_id)
    .execute(&mut *db)
    .await?;
    sqlx::query(
        "select id from classes where id = (select class_id from enrollments where id = $1) or id = $2
         order by id for no key update",
    )
    .bind(enrollment_id)
    .bind(target)
    .execute(&mut *db)
    .await?;
    let class_id = staff::lock_enrollment(&mut *db, actor, enrollment_id, Role::Coordinator).await?;
    let released: bool = sqlx::query_scalar("select exists (select 1 from decisions where enrollment_id = $1)")
        .bind(enrollment_id)
        .fetch_one(db)
        .await?;
    if released {
        return Err(StoreError::AlreadyReleased);
    }
    Ok(class_id)
}

async fn mark_withdrawn(db: &mut PgConnection, enrollment_id: Uuid, reason: &str) -> Result<(), StoreError> {
    sqlx::query("update enrollments set withdrawn_at = now(), withdraw_reason = $2 where id = $1")
        .bind(enrollment_id)
        .bind(reason)
        .execute(db)
        .await?;
    Ok(())
}

/// Giữ lịch sử. Chỗ doanh nghiệp quay về chưa giao.
pub async fn withdraw(pool: &PgPool, actor: Uuid, enrollment_id: Uuid, reason: &str) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    lock(&mut tx, actor, enrollment_id, None).await?;
    mark_withdrawn(&mut tx, enrollment_id, reason).await?;
    sqlx::query(
        "update seats set state = 'unassigned', assignee_email = null, assignee_name = null, enrollment_id = null,
                updated_at = now() where enrollment_id = $1",
    )
    .bind(enrollment_id)
    .execute(&mut *tx)
    .await?;
    let detail = json!({ "reason": reason });
    let id = enrollment_id.to_string();
    audit::record(&mut tx, Some(actor), None, "enrollment.withdrawn", "enrollment", &id, detail).await?;
    tx.commit().await?;
    Ok(())
}

/// Lớp đích phải cùng phiên bản (bằng chứng gắn với điều kiện của phiên bản), đang nhận và còn chỗ.
async fn check_target(db: &mut PgConnection, source: Uuid, target: Uuid) -> Result<(), StoreError> {
    let (same_version, closed, cancelled, full): (bool, bool, bool, bool) = sqlx::query_as(concat!(
        "select t.version_id = s.version_id,
                t.kind = 'self_paced' and ",
        today!(),
        " not between t.starts_on and t.ends_on,
                t.cancelled_at is not null, ",
        taken_count!("t.id"),
        " >= t.capacity
         from classes s, classes t where s.id = $1 and t.id = $2"
    ))
    .bind(source)
    .bind(target)
    .fetch_one(db)
    .await?;
    if cancelled {
        return Err(StoreError::ClassCancelled);
    }
    if !same_version {
        let message = "Lớp mới phải cùng khóa học và cùng phiên bản.";
        return Err(StoreError::Invalid { field: "classId", message });
    }
    if closed {
        return Err(StoreError::Conflict);
    }
    if full {
        return Err(StoreError::ClassFull);
    }
    Ok(())
}

/// Ghi danh mới ở lớp đích, hoặc mở lại ghi danh đã rút ở đó. Đang học ở đó thì `Conflict`.
async fn open_at(db: &mut PgConnection, old: Uuid, target: Uuid) -> Result<Uuid, StoreError> {
    sqlx::query_scalar(
        "insert into enrollments (class_id, user_id, organization_id, transferred_from)
         select $2, user_id, organization_id, id from enrollments where id = $1
         on conflict (class_id, user_id) do update
           set withdrawn_at = null, withdraw_reason = null, transferred_from = excluded.transferred_from,
               organization_id = excluded.organization_id
           where enrollments.withdrawn_at is not null
         returning id",
    )
    .bind(old)
    .bind(target)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::Conflict)
}

/// Mang theo bài học, bài thi và bằng chứng. Bằng chứng được chép kèm người ghi và thời điểm gốc.
async fn carry_over(db: &mut PgConnection, old: Uuid, new: Uuid) -> Result<(), StoreError> {
    let both_open: bool = sqlx::query_scalar(
        "select exists (select 1 from attempts a join attempts b on b.exam_id = a.exam_id
                        where a.enrollment_id = $1 and b.enrollment_id = $2
                          and a.status = 'in_progress' and b.status = 'in_progress')",
    )
    .bind(old)
    .bind(new)
    .fetch_one(&mut *db)
    .await?;
    let both_submitting: bool = sqlx::query_scalar(
        "select exists (select 1 from submissions a join submissions b on b.assignment_id = a.assignment_id
                        where a.enrollment_id = $1 and b.enrollment_id = $2
                          and a.state in ('draft', 'submitted') and b.state in ('draft', 'submitted'))",
    )
    .bind(old)
    .bind(new)
    .fetch_one(&mut *db)
    .await?;
    if both_open || both_submitting {
        return Err(StoreError::Conflict);
    }
    // Lượt thi chuyển theo người, để không được thêm lượt và bài chờ chấm không mất.
    sqlx::query(
        "update attempts set enrollment_id = $2, number = number + coalesce((select max(x.number) from attempts x
             where x.enrollment_id = $2 and x.exam_id = attempts.exam_id), 0)
         where enrollment_id = $1",
    )
    .bind(old)
    .bind(new)
    .execute(&mut *db)
    .await?;
    sqlx::query(
        "insert into scorm_states (enrollment_id, lesson_id, sequence, lesson_status, lesson_location, suspend_data,
             practice_score, total_seconds, updated_at)
         select $2, lesson_id, sequence, lesson_status, lesson_location, suspend_data, practice_score,
             total_seconds, updated_at
         from scorm_states where enrollment_id = $1 on conflict do nothing",
    )
    .bind(old)
    .bind(new)
    .execute(&mut *db)
    .await?;
    sqlx::query(
        "insert into lesson_progress (enrollment_id, lesson_id, last_block, answers, started_at, completed_at, updated_at)
         select $2, lesson_id, last_block, answers, started_at, completed_at, updated_at
         from lesson_progress where enrollment_id = $1 on conflict do nothing",
    )
    .bind(old)
    .bind(new)
    .execute(&mut *db)
    .await?;
    // Bài nộp, video và giờ thêm đi theo người; ghi chú gắn với người và bài nên tự còn.
    const MOVED: [&str; 4] = [
        "update submissions set enrollment_id = $2, number = number + coalesce((select max(x.number) from submissions x
             where x.enrollment_id = $2 and x.assignment_id = submissions.assignment_id), 0)
         where enrollment_id = $1",
        "insert into video_progress (enrollment_id, lesson_id, block_id, position_seconds, watched, updated_at)
         select $2, lesson_id, block_id, position_seconds, watched, updated_at
         from video_progress where enrollment_id = $1 on conflict do nothing",
        "insert into accommodations (enrollment_id, extra_percent, reason, approved_by, approved_at)
         select $2, extra_percent, reason, approved_by, approved_at
         from accommodations where enrollment_id = $1 on conflict do nothing",
        // Yêu cầu đang mở đi cùng bài của nó; học bù gắn với buổi của lớp cũ nên ở lại.
        "update learner_requests set enrollment_id = $2
         where enrollment_id = $1 and state = 'open' and kind not in ('makeup', 'extension')",
    ];
    for sql in MOVED {
        sqlx::query(sql).bind(old).bind(new).execute(&mut *db).await?;
    }
    // Chuyên cần tính lại theo buổi của lớp mới; chỉ miễn chuyên cần là mang theo.
    sqlx::query(
        "insert into evidence (enrollment_id, criterion_id, status, detail, reason, recorded_by, recorded_at)
         select $2, v.criterion_id, v.status, v.detail, v.reason, v.recorded_by, v.recorded_at
         from evidence v join criteria c on c.id = v.criterion_id
         where v.enrollment_id = $1 and (c.kind <> 'attendance' or v.status = 'exempt')
         order by v.id",
    )
    .bind(old)
    .bind(new)
    .execute(&mut *db)
    .await?;
    evidence::from_attendance(db, &[new], false).await
}

/// Trả ghi danh ở lớp mới. Chỗ doanh nghiệp đi theo người, vẫn thuộc đơn cũ.
pub async fn transfer(
    pool: &PgPool,
    actor: Uuid,
    enrollment_id: Uuid,
    target: Uuid,
    reason: &str,
) -> Result<Uuid, StoreError> {
    let mut tx = pool.begin().await?;
    let source = lock(&mut tx, actor, enrollment_id, Some(target)).await?;
    if source == target {
        return Err(StoreError::Invalid { field: "classId", message: "Đang học ở lớp này." });
    }
    staff::require(&mut tx, actor, target, Role::Coordinator).await?;
    check_target(&mut tx, source, target).await?;
    // Rút trước: trigger `seats_guard` chỉ cho chỗ đang học đổi ghi danh khi ghi danh cũ đã rút.
    mark_withdrawn(&mut tx, enrollment_id, reason).await?;
    let new = open_at(&mut tx, enrollment_id, target).await?;
    carry_over(&mut tx, enrollment_id, new).await?;
    sqlx::query("update seats set enrollment_id = $2, updated_at = now() where enrollment_id = $1")
        .bind(enrollment_id)
        .bind(new)
        .execute(&mut *tx)
        .await?;
    let detail = json!({ "classId": target, "newEnrollmentId": new, "reason": reason });
    let id = enrollment_id.to_string();
    audit::record(&mut tx, Some(actor), None, "enrollment.transferred", "enrollment", &id, detail).await?;
    tx.commit().await?;
    Ok(new)
}
