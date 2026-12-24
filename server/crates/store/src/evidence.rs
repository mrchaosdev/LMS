//! Điểm danh và bằng chứng. Mọi nơi ghi bằng chứng đều khóa ghi danh trước, để không chen với công bố.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{
    StoreError, audit,
    staff::{self, Role},
};

/// Toàn bộ học viên của lớp với ô điểm danh của một buổi. Nhân sự của lớp.
pub async fn attendance(pool: &PgPool, actor: Uuid, class_id: Uuid, session_id: Uuid) -> Result<Vec<Value>, StoreError> {
    let mut db = pool.acquire().await?;
    staff::require(&mut db, actor, class_id, Role::Any).await?;
    require_session(&mut db, class_id, session_id).await?;
    Ok(sqlx::query_scalar(concat!(
        "select jsonb_build_object('enrollmentId', e.id, 'fullName', u.full_name, 'present', a.present)
         from enrollments e
         join users u on u.id = e.user_id
         left join attendance a on a.enrollment_id = e.id and a.session_id = $3
         where e.class_id = $2 and e.withdrawn_at is null and ",
        is_staff!("e.class_id", ""),
        " order by u.full_name, e.id"
    ))
    .bind(actor)
    .bind(class_id)
    .bind(session_id)
    .fetch_all(&mut *db)
    .await?)
}

async fn require_session(db: &mut PgConnection, class_id: Uuid, session_id: Uuid) -> Result<(), StoreError> {
    sqlx::query_scalar::<_, Uuid>("select id from class_sessions where id = $1 and class_id = $2")
        .bind(session_id)
        .bind(class_id)
        .fetch_optional(db)
        .await?
        .map(|_| ())
        .ok_or(StoreError::NotFound)
}

/// Ghi điểm danh: giảng viên của lớp hoặc quản trị. `enrollments` không trùng nhau, `present` cùng thứ tự.
pub async fn save_attendance(
    pool: &PgPool,
    actor: Uuid,
    class_id: Uuid,
    session_id: Uuid,
    enrollments: &[Uuid],
    present: &[bool],
) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    staff::require(&mut tx, actor, class_id, Role::Instructor).await?;
    staff::require_running(&mut tx, class_id).await?;
    require_session(&mut tx, class_id, session_id).await?;
    let locked: Vec<Uuid> = sqlx::query_scalar(
        "select id from enrollments where id = any($1) and class_id = $2 and user_id <> $3 and withdrawn_at is null
         order by id for no key update",
    )
    .bind(enrollments)
    .bind(class_id)
    .bind(actor)
    .fetch_all(&mut *tx)
    .await?;
    if locked.len() != enrollments.len() {
        return Err(StoreError::Invalid { field: "entries", message: "Có học viên không thuộc lớp." });
    }
    // Người đã công bố: gửi lại đúng giá trị cũ thì bỏ qua, đổi thì từ chối.
    let changes_released: bool = sqlx::query_scalar(
        "select exists (select 1 from unnest($2::uuid[], $3::bool[]) x(id, present)
           join decisions d on d.enrollment_id = x.id
           left join attendance a on a.enrollment_id = x.id and a.session_id = $1
           where a.present is distinct from x.present)",
    )
    .bind(session_id)
    .bind(enrollments)
    .bind(present)
    .fetch_one(&mut *tx)
    .await?;
    if changes_released {
        return Err(StoreError::AlreadyReleased);
    }
    sqlx::query(
        "insert into attendance (session_id, enrollment_id, present, recorded_by)
         select $1, x.id, x.present, $4 from unnest($2::uuid[], $3::bool[]) x(id, present)
         on conflict (session_id, enrollment_id) do update
           set present = excluded.present, recorded_by = excluded.recorded_by, recorded_at = now()
           where attendance.present <> excluded.present",
    )
    .bind(session_id)
    .bind(enrollments)
    .bind(present)
    .bind(actor)
    .execute(&mut *tx)
    .await?;
    from_attendance(&mut tx, enrollments, false).await?;
    let detail = json!({ "classId": class_id, "entries": enrollments.len() });
    audit::record(&mut tx, Some(actor), None, "attendance.saved", "class_session", &session_id.to_string(), detail)
        .await?;
    tx.commit().await?;
    Ok(())
}

/// Tính lại chuyên cần; chỉ thêm dòng khi trạng thái đổi. Miễn, "đạt" do người ghi và kết quả đã công bố giữ
/// nguyên. `appeal` là đang xử lý yêu cầu: được ghi cả sau công bố nhưng chỉ ghi "đạt".
pub(crate) async fn from_attendance(db: &mut PgConnection, enrollments: &[Uuid], appeal: bool) -> Result<(), StoreError> {
    sqlx::query(
        "insert into evidence (enrollment_id, criterion_id, status, detail)
         select e.id, c.id, n.status, jsonb_build_object('present', t.present, 'total', t.total)
         from enrollments e
         join classes cl on cl.id = e.class_id
         join criteria c on c.version_id = cl.version_id and c.kind = 'attendance'
         cross join lateral (
           select count(*) as total, count(*) filter (where a.present) as present
           from class_sessions s left join attendance a on a.session_id = s.id and a.enrollment_id = e.id
           where s.class_id = cl.id) t
         cross join lateral (
           select (case when t.present * 100 >= t.total * coalesce((c.config->>'minPercent')::numeric, 100)
                        then 'met' else 'missing' end)::evidence_status as status) n
         left join lateral (select v.status, v.recorded_by from evidence v
                            where v.enrollment_id = e.id and v.criterion_id = c.id order by v.id desc limit 1) now on true
         where e.id = any($1) and e.withdrawn_at is null and cl.cancelled_at is null and t.total > 0 and now.status is distinct from n.status
           and now.status is distinct from 'exempt'::evidence_status
           and not coalesce(now.status = 'met' and now.recorded_by is not null, false)
           and case when $2 then n.status = 'met' else not exists (select 1 from decisions d where d.enrollment_id = e.id) end",
    )
    .bind(enrollments)
    .bind(appeal)
    .execute(db)
    .await?;
    Ok(())
}

/// Bài học bắt buộc đã xong. Đã đạt thì không hạ. Người gọi đang giữ khóa ghi danh.
pub(crate) async fn from_lessons(db: &mut PgConnection, enrollment_id: Uuid) -> Result<(), StoreError> {
    sqlx::query(
        "insert into evidence (enrollment_id, criterion_id, status, detail)
         select e.id, c.id, (case when t.done >= t.total then 'met' else 'missing' end)::evidence_status,
                jsonb_build_object('done', t.done, 'total', t.total)
         from enrollments e
         join classes cl on cl.id = e.class_id
         join criteria c on c.version_id = cl.version_id and c.kind = 'lessons'
         cross join lateral (
           select count(*) as total,
                  count(*) filter (where s.lesson_status in ('passed', 'completed') or p.completed_at is not null) as done
           from lessons l left join scorm_states s on s.lesson_id = l.id and s.enrollment_id = e.id
           left join lesson_progress p on p.lesson_id = l.id and p.enrollment_id = e.id
           where l.version_id = cl.version_id and l.required) t
         left join lateral (select v.status, v.detail from evidence v
                            where v.enrollment_id = e.id and v.criterion_id = c.id order by v.id desc limit 1) now on true
         where e.id = $1 and e.withdrawn_at is null and cl.cancelled_at is null and (now.status is null or now.status in ('missing', 'failed'))
           and now.detail is distinct from jsonb_build_object('done', t.done, 'total', t.total)
           and not exists (select 1 from decisions d where d.enrollment_id = e.id)",
    )
    .bind(enrollment_id)
    .execute(db)
    .await?;
    Ok(())
}

/// Kết quả tốt nhất đã chấm của đề trong lượt `attempt_id`. Người gọi đang giữ khóa ghi danh.
pub(crate) async fn from_exam(db: &mut PgConnection, attempt_id: Uuid, appeal: bool) -> Result<(), StoreError> {
    sqlx::query(
        "insert into evidence (enrollment_id, criterion_id, status, detail)
         select e.id, c.id, (case when best.ok then 'met' else 'failed' end)::evidence_status,
                jsonb_build_object('score', best.score, 'maxScore', best.max_score)
         from attempts this
         join enrollments e on e.id = this.enrollment_id
         join classes cl on cl.id = e.class_id
         join exams x on x.id = this.exam_id
         join criteria c on c.version_id = cl.version_id and c.kind = 'exam' and c.config->>'examId' = x.id::text
         cross join lateral (
           select a.score, a.max_score, a.score::bigint * 100 >= a.max_score::bigint * x.pass_percent as ok
           from attempts a where a.exam_id = x.id and a.enrollment_id = e.id and a.status = 'graded'
           order by ok desc, a.score::numeric / a.max_score desc limit 1) best
         left join lateral (select v.status, v.detail, v.recorded_by from evidence v
                            where v.enrollment_id = e.id and v.criterion_id = c.id order by v.id desc limit 1) now on true
         where this.id = $1 and e.withdrawn_at is null and cl.cancelled_at is null and now.status is distinct from 'exempt'::evidence_status
           and (now.status is distinct from (case when best.ok then 'met' else 'failed' end)::evidence_status
                or now.detail is distinct from jsonb_build_object('score', best.score, 'maxScore', best.max_score))
           and not coalesce(now.status = 'met' and now.recorded_by is not null, false)
           and case when $2 then best.ok else not exists (select 1 from decisions d where d.enrollment_id = e.id) end",
    )
    .bind(attempt_id)
    .bind(appeal)
    .execute(db)
    .await?;
    Ok(())
}

/// Lần nộp đã chấm tốt nhất của một đề bài. Người gọi đang giữ khóa ghi danh.
pub(crate) async fn from_assignment(db: &mut PgConnection, enrollment_id: Uuid, assignment_id: Uuid, appeal: bool) -> Result<(), StoreError> {
    sqlx::query(
        "insert into evidence (enrollment_id, criterion_id, status, detail)
         select e.id, c.id, n.status, jsonb_build_object('score', best.points, 'maxScore', best.max_points)
         from enrollments e
         join classes cl on cl.id = e.class_id
         join criteria c on c.version_id = cl.version_id and c.kind = 'assignment' and c.config->>'assignmentId' = $2::uuid::text
         cross join lateral (
           select s.points, s.max_points, s.passed from submissions s
           where s.assignment_id = $2 and s.enrollment_id = e.id and s.state = 'graded'
           order by s.passed desc, s.points desc limit 1) best
         cross join lateral (select (case when best.passed then 'met' else 'failed' end)::evidence_status as status) n
         left join lateral (select v.status, v.detail, v.recorded_by from evidence v
                            where v.enrollment_id = e.id and v.criterion_id = c.id order by v.id desc limit 1) now on true
         where e.id = $1 and e.withdrawn_at is null and cl.cancelled_at is null and now.status is distinct from 'exempt'::evidence_status
           and (now.status is distinct from n.status
                or now.detail is distinct from jsonb_build_object('score', best.points, 'maxScore', best.max_points))
           and not coalesce(now.status = 'met' and now.recorded_by is not null, false)
           and case when $3 then n.status = 'met' else not exists (select 1 from decisions d where d.enrollment_id = e.id) end",
    )
    .bind(enrollment_id)
    .bind(assignment_id)
    .bind(appeal)
    .execute(db)
    .await?;
    Ok(())
}

/// Dòng `EvidenceEntry` của `v`, người ghi là `u`.
macro_rules! entry {
    ($detail:literal) => {
        concat!(
            "jsonb_build_object('status', v.status, 'detail', ", $detail,
            ", 'note', v.reason, 'recordedBy', u.full_name, 'recordedAt', ", utc!("v.recorded_at"), ")"
        )
    };
}

/// Ai ghi, lúc nào, vì sao; mới nhất trước. Nhân sự của lớp hoặc chính học viên.
/// Học viên chưa được công bố không thấy điểm do người chấm.
pub async fn history(
    pool: &PgPool,
    actor: Uuid,
    enrollment_id: Uuid,
    criterion_id: Uuid,
) -> Result<Vec<Value>, StoreError> {
    let hide_score: bool = sqlx::query_scalar(concat!(
        "select e.user_id = $1 and not exists (select 1 from decisions d where d.enrollment_id = e.id)
           and exists (select 1 from attempts a where a.enrollment_id = e.id and a.graded_by is not null
                       and a.exam_id::text = c.config->>'examId')
         from enrollments e
         join classes cl on cl.id = e.class_id
         join criteria c on c.version_id = cl.version_id and c.id = $3
         where e.id = $2 and (e.user_id = $1 or ",
        is_staff!("e.class_id", ""),
        ")"
    ))
    .bind(actor)
    .bind(enrollment_id)
    .bind(criterion_id)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)?;
    Ok(sqlx::query_scalar(concat!(
        "select ",
        entry!("case when $3 then '{}'::jsonb else v.detail end"),
        " from evidence v left join users u on u.id = v.recorded_by
         where v.enrollment_id = $1 and v.criterion_id = $2
         order by v.id desc limit 100"
    ))
    .bind(enrollment_id)
    .bind(criterion_id)
    .bind(hide_score)
    .fetch_all(pool)
    .await?)
}

async fn current(db: &mut PgConnection, enrollment_id: Uuid, criterion_id: Uuid) -> Result<Option<Value>, StoreError> {
    Ok(sqlx::query_scalar(concat!(
        "select ",
        entry!("v.detail"),
        " from evidence v left join users u on u.id = v.recorded_by
         where v.enrollment_id = $1 and v.criterion_id = $2
         order by v.id desc limit 1"
    ))
    .bind(enrollment_id)
    .bind(criterion_id)
    .fetch_optional(db)
    .await?)
}

/// Loại điều kiện thuộc đúng phiên bản của lớp; kết quả đã công bố thì `AlreadyReleased`.
async fn criterion_kind(db: &mut PgConnection, enrollment_id: Uuid, criterion_id: Uuid) -> Result<String, StoreError> {
    let (kind, released): (String, bool) = sqlx::query_as(
        "select c.kind::text, exists (select 1 from decisions d where d.enrollment_id = e.id)
         from enrollments e
         join classes cl on cl.id = e.class_id
         join criteria c on c.version_id = cl.version_id
         where e.id = $1 and c.id = $2",
    )
    .bind(enrollment_id)
    .bind(criterion_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::Invalid { field: "criterionId", message: "Điều kiện không thuộc khóa học này." })?;
    if released {
        return Err(StoreError::AlreadyReleased);
    }
    Ok(kind)
}

/// Thêm dòng khi trạng thái hoặc ghi chú đổi. Trả dòng đang có hiệu lực và có thêm hay không.
async fn append(
    db: &mut PgConnection,
    actor: Uuid,
    enrollment_id: Uuid,
    criterion_id: Uuid,
    status: &str,
    note: Option<&str>,
) -> Result<(Value, bool), StoreError> {
    let added = sqlx::query(
        "insert into evidence (enrollment_id, criterion_id, status, reason, recorded_by)
         select $1, $2, $3::evidence_status, $4, $5
         where not exists (
           select 1 from (select v.status, v.reason from evidence v
                          where v.enrollment_id = $1 and v.criterion_id = $2 order by v.id desc limit 1) now
           where now.status = $3::evidence_status and now.reason is not distinct from $4)",
    )
    .bind(enrollment_id)
    .bind(criterion_id)
    .bind(status)
    .bind(note)
    .bind(actor)
    .execute(&mut *db)
    .await?
    .rows_affected()
        == 1;
    let entry = current(db, enrollment_id, criterion_id).await?.ok_or(StoreError::NotFound)?;
    Ok((entry, added))
}

/// Kết quả thực hành hoặc ghi tay. Chỉ giảng viên của lớp.
pub async fn record(
    pool: &PgPool,
    actor: Uuid,
    enrollment_id: Uuid,
    criterion_id: Uuid,
    status: &str,
    note: Option<&str>,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    staff::lock_enrollment(&mut tx, actor, enrollment_id, Role::Instructor).await?;
    let kind = criterion_kind(&mut tx, enrollment_id, criterion_id).await?;
    if kind != "practical" && kind != "manual" {
        return Err(StoreError::Invalid { field: "criterionId", message: "Điều kiện này do hệ thống ghi." });
    }
    let (entry, added) = append(&mut tx, actor, enrollment_id, criterion_id, status, note).await?;
    if added {
        let detail = json!({ "criterionId": criterion_id, "status": status });
        audit::record(&mut tx, Some(actor), None, "evidence.recorded", "enrollment", &enrollment_id.to_string(), detail)
            .await?;
    }
    tx.commit().await?;
    Ok(entry)
}

/// Miễn một điều kiện. Chỉ điều phối viên của lớp.
pub async fn exempt(
    pool: &PgPool,
    actor: Uuid,
    enrollment_id: Uuid,
    criterion_id: Uuid,
    reason: &str,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    staff::lock_enrollment(&mut tx, actor, enrollment_id, Role::Coordinator).await?;
    criterion_kind(&mut tx, enrollment_id, criterion_id).await?;
    let (entry, added) = append(&mut tx, actor, enrollment_id, criterion_id, "exempt", Some(reason)).await?;
    if added {
        let detail = json!({ "criterionId": criterion_id, "reason": reason });
        audit::record(&mut tx, Some(actor), None, "evidence.exempted", "enrollment", &enrollment_id.to_string(), detail)
            .await?;
    }
    tx.commit().await?;
    Ok(entry)
}
