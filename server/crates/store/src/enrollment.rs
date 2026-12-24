//! Học viên của lớp: bảng bằng chứng, ghi danh và gia hạn.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{
    Paging, StoreError, account, audit,
    staff::{self, Role},
};

/// Bộ lọc dùng chung: `$1` người gọi, `$2` lớp, `$3` từ khóa, `$4` trạng thái.
macro_rules! learners_filtered {
    () => {
        concat!(
            "select * from (
               select e.id, u.full_name,
                 case when e.withdrawn_at is not null then 'withdrawn'
                      when exists (select 1 from decisions d where d.enrollment_id = e.id) then 'released'
                      when ",
            has_open_requirement!(),
            " then 'held' else 'ready' end as state
               from enrollments e
               join classes cl on cl.id = e.class_id
               join users u on u.id = e.user_id
               where cl.id = $2 and ",
            is_staff!("cl.id", ""),
            " and ",
            contains_text!("u.full_name || ' ' || u.email", "$3"),
            ") x where case when $4::text is null then x.state <> 'withdrawn' else x.state = $4 end"
        )
    };
}

/// Tiêu đề cột điều kiện và các dòng: họ tên, email, tổ chức, trạng thái, mã chứng chỉ, hạn học, từng điều kiện.
pub async fn export_learners(
    pool: &PgPool,
    actor: Uuid,
    class_id: Uuid,
    term: &str,
    state: Option<&str>,
) -> Result<(Vec<String>, audit::Rows), StoreError> {
    staff::require(&mut *pool.acquire().await?, actor, class_id, Role::Any).await?;
    let criteria: Vec<String> = sqlx::query_scalar(
        "select c.label from criteria c join classes cl on cl.version_id = c.version_id
         where cl.id = $1 order by c.position",
    )
    .bind(class_id)
    .fetch_all(pool)
    .await?;
    let rows = sqlx::query_scalar(concat!(
        "select array[u.full_name, u.email, o.name, f.state, ",
        certificate_code!(),
        ", to_char(e.expires_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD')]
             || array(select ",
        latest_status!(),
        " from criteria c where c.version_id = cl.version_id order by c.position)
         from (",
        learners_filtered!(),
        ") f
         join enrollments e on e.id = f.id
         join classes cl on cl.id = e.class_id
         join users u on u.id = e.user_id
         left join organizations o on o.id = e.organization_id
         order by f.full_name, f.id limit $5"
    ))
    .bind(actor)
    .bind(class_id)
    .bind(term)
    .bind(state)
    .bind(audit::EXPORT_FETCH)
    .fetch_all(pool)
    .await?;
    Ok((criteria, audit::exported(pool, actor, &format!("learners:{class_id}"), rows).await?))
}

/// Học viên xếp theo họ tên. `state`: `ready`, `held`, `released`, `withdrawn`; bỏ trống là mọi người chưa rút.
pub async fn learners(
    pool: &PgPool,
    actor: Uuid,
    class_id: Uuid,
    term: &str,
    state: Option<&str>,
    page: Paging,
) -> Result<Value, StoreError> {
    staff::require(&mut *pool.acquire().await?, actor, class_id, Role::Any).await?;
    Ok(sqlx::query_scalar(listing!(
        learners_filtered!(),
        "full_name, id",
        concat!(
            "(select jsonb_build_object('enrollmentId', e.id, 'fullName', u.full_name, 'email', u.email,
                 'organizationName', o.name, 'state', f.state, 'certificateCode', ",
            certificate_code!(),
            ", 'expiresAt', ",
            utc!("e.expires_at"),
            ", 'evidence', (select coalesce(jsonb_agg(jsonb_build_object('criterionId', c.id, 'status', ",
            latest_status!(),
            ") order by c.position), '[]'::jsonb) from criteria c where c.version_id = cl.version_id))
               from enrollments e
               join classes cl on cl.id = e.class_id
               join users u on u.id = e.user_id
               left join organizations o on o.id = e.organization_id
               where e.id = f.id) || (select jsonb_build_object('missingRequirements', ",
            missing_requirements!("(select rv.course_id from course_versions rv where rv.id = cl.version_id)", "e.user_id"),
            ", 'extraPercent', (select x.extra_percent from accommodations x where x.enrollment_id = e.id))
               from enrollments e join classes cl on cl.id = e.class_id where e.id = f.id)"
        ),
        "$5",
        "$6"
    ))
    .bind(actor)
    .bind(class_id)
    .bind(term)
    .bind(state)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// `email` đã chuẩn hóa và không trùng nhau.
pub struct NewLearner {
    pub email: String,
    pub full_name: String,
}

pub struct Enrolled {
    pub added: usize,
    pub already: usize,
    /// Thiếu khóa tiên quyết nên chưa ghi danh: (email, tên các khóa chưa đạt).
    pub blocked: Vec<(String, Vec<String>)>,
}

/// Ghi danh theo email. Người đã có trong lớp được bỏ qua. Vượt sĩ số thì không ghi ai.
/// Người thiếu khóa tiên quyết bị giữ lại, trừ khi có `waiver` là lý do cho vào học.
pub async fn enroll(
    pool: &PgPool,
    actor: Uuid,
    class_id: Uuid,
    learners: &[NewLearner],
    waiver: Option<&str>,
) -> Result<Enrolled, StoreError> {
    let mut tx = pool.begin().await?;
    let result = enroll_in(&mut tx, actor, class_id, learners, waiver).await?;
    tx.commit().await?;
    Ok(result)
}

/// Đã đang học ở lớp, và các khóa tiên quyết còn thiếu. Người chưa có tài khoản thì thiếu mọi khóa.
async fn standing(db: &mut PgConnection, class_id: Uuid, email: &str) -> Result<(bool, Vec<String>), StoreError> {
    Ok(sqlx::query_as(concat!(
        "select exists (select 1 from enrollments e where e.class_id = cl.id and e.user_id = u.id
                        and e.withdrawn_at is null), ",
        missing_requirements!("v.course_id", "u.id"),
        " from classes cl join course_versions v on v.id = cl.version_id
          left join users u on lower(u.email) = lower($2)
          where cl.id = $1"
    ))
    .bind(class_id)
    .bind(email)
    .fetch_one(db)
    .await?)
}

/// Đường ghi danh của điều phối viên: kiểm quyền, khóa lớp, xét tiên quyết, đếm sĩ số. Người gọi giữ transaction.
pub(crate) async fn enroll_in(
    db: &mut PgConnection,
    actor: Uuid,
    class_id: Uuid,
    learners: &[NewLearner],
    waiver: Option<&str>,
) -> Result<Enrolled, StoreError> {
    staff::require(&mut *db, actor, class_id, Role::Coordinator).await?;
    // Khóa lớp để hai lần ghi danh không cùng vượt sĩ số.
    let (capacity, closed, cancelled): (i32, bool, bool) = sqlx::query_as(
        "select capacity, kind = 'self_paced'
                  and (now() at time zone 'Asia/Ho_Chi_Minh')::date not between starts_on and ends_on,
                cancelled_at is not null
         from classes where id = $1 for no key update",
    )
    .bind(class_id)
    .fetch_one(&mut *db)
    .await?;
    if cancelled {
        return Err(StoreError::ClassCancelled);
    }
    let (mut added, mut already, mut waived) = (0, 0, 0);
    let mut blocked = Vec::new();
    for learner in learners {
        let (enrolled, missing) = standing(&mut *db, class_id, &learner.email).await?;
        if enrolled {
            already += 1;
            continue;
        }
        // Xét trước khi tạo tài khoản: người bị giữ lại không nhận thư nào.
        if !missing.is_empty() && waiver.is_none() {
            blocked.push((learner.email.clone(), missing));
            continue;
        }
        let user = account::ensure_user(&mut *db, &learner.email, &learner.full_name).await?;
        sqlx::query("insert into memberships (user_id, role) values ($1, 'learner') on conflict do nothing")
            .bind(user.id)
            .execute(&mut *db)
            .await?;
        let reason = waiver.filter(|_| !missing.is_empty());
        let inserted = sqlx::query(
            // Người đã rút được ghi danh lại.
            "insert into enrollments (class_id, user_id, requirement_waiver) values ($1, $2, $3)
             on conflict (class_id, user_id) do update
               set withdrawn_at = null, withdraw_reason = null, requirement_waiver = excluded.requirement_waiver
               where enrollments.withdrawn_at is not null",
        )
        .bind(class_id)
        .bind(user.id)
        .bind(reason)
        .execute(&mut *db)
        .await?
        .rows_affected() as usize;
        added += inserted;
        already += 1 - inserted;
        waived += if reason.is_some() { inserted } else { 0 };
    }
    if added > 0 {
        // Lớp tự học chỉ nhận người mới trong thời gian ghi danh.
        if closed {
            return Err(StoreError::Conflict);
        }
        // Tính cả chỗ doanh nghiệp đang giữ.
        let taken: i64 = sqlx::query_scalar(concat!("select ", taken_count!("$1")))
            .bind(class_id)
            .fetch_one(&mut *db)
            .await?;
        if taken > i64::from(capacity) {
            return Err(StoreError::ClassFull);
        }
        let mut detail = json!({ "added": added });
        if waived > 0 {
            detail["waived"] = waived.into();
            detail["reason"] = waiver.into();
        }
        audit::record(&mut *db, Some(actor), None, "class.enrolled", "class", &class_id.to_string(), detail).await?;
    }
    Ok(Enrolled { added, already, blocked })
}

/// Gia hạn cho một người ở lớp tự học. Trả hạn mới.
pub async fn extend(
    pool: &PgPool,
    actor: Uuid,
    enrollment_id: Uuid,
    expires_at: OffsetDateTime,
    reason: &str,
) -> Result<OffsetDateTime, StoreError> {
    let mut tx = pool.begin().await?;
    staff::lock_enrollment(&mut tx, actor, enrollment_id, Role::Coordinator).await?;
    let (self_paced, later): (bool, bool) = sqlx::query_as(
        "select cl.kind = 'self_paced', $2 > now() and (e.expires_at is null or $2 > e.expires_at)
         from enrollments e join classes cl on cl.id = e.class_id where e.id = $1",
    )
    .bind(enrollment_id)
    .bind(expires_at)
    .fetch_one(&mut *tx)
    .await?;
    if !self_paced {
        return Err(StoreError::Conflict);
    }
    if !later {
        return Err(StoreError::Invalid { field: "expiresAt", message: "Hạn mới phải ở tương lai và sau hạn cũ." });
    }
    let stored: OffsetDateTime =
        sqlx::query_scalar("update enrollments set expires_at = $2 where id = $1 returning expires_at")
            .bind(enrollment_id)
            .bind(expires_at)
            .fetch_one(&mut *tx)
            .await?;
    let detail = json!({ "expiresAt": stored.unix_timestamp(), "reason": reason });
    audit::record(&mut tx, Some(actor), None, "enrollment.extended", "enrollment", &enrollment_id.to_string(), detail)
        .await?;
    tx.commit().await?;
    Ok(stored)
}
