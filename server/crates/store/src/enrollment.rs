//! Học viên của lớp: bảng bằng chứng, ghi danh và gia hạn.
use serde_json::{Value, json};
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{
    StoreError, account, audit,
    staff::{self, Role},
};

/// Một trang học viên xếp theo họ tên. `state`: `ready`, `held`, `released` hoặc bỏ trống.
pub async fn learners(
    pool: &PgPool,
    actor: Uuid,
    class_id: Uuid,
    state: Option<&str>,
    after: Option<Uuid>,
    limit: i64,
) -> Result<Vec<Value>, StoreError> {
    staff::require(&mut *pool.acquire().await?, actor, class_id, Role::Any).await?;
    Ok(sqlx::query_scalar(concat!(
        "with rows as (
           select e.id, u.full_name, u.email, e.expires_at, o.name as organization, cl.version_id,
             case when exists (select 1 from decisions d where d.enrollment_id = e.id) then 'released'
                  when ",
        has_open_requirement!(),
        " then 'held' else 'ready' end as state, ",
        certificate_code!(),
        " as certificate
           from enrollments e
           join classes cl on cl.id = e.class_id
           join users u on u.id = e.user_id
           left join organizations o on o.id = e.organization_id
           where cl.id = $2 and ",
        is_staff!("cl.id", ""),
        "), page as (
           select * from rows
           where ($3::text is null or state = $3)
             and ($4::uuid is null or (full_name, id) >
                  (select p.full_name, p.id from rows p where p.id = $4))
           order by full_name, id limit $5)
         select jsonb_build_object('enrollmentId', e.id, 'fullName', e.full_name, 'email', e.email,
           'organizationName', e.organization, 'state', e.state, 'certificateCode', e.certificate,
           'expiresAt', ",
        utc!("e.expires_at"),
        ", 'evidence', (select coalesce(jsonb_agg(jsonb_build_object('criterionId', c.id, 'status', ",
        latest_status!(),
        ") order by c.position), '[]'::jsonb) from criteria c where c.version_id = e.version_id))
         from page e order by e.full_name, e.id"
    ))
    .bind(actor)
    .bind(class_id)
    .bind(state)
    .bind(after)
    .bind(limit)
    .fetch_all(pool)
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
}

/// Ghi danh theo email. Người đã có trong lớp được bỏ qua. Vượt sĩ số thì không ghi ai.
pub async fn enroll(
    pool: &PgPool,
    actor: Uuid,
    class_id: Uuid,
    learners: &[NewLearner],
) -> Result<Enrolled, StoreError> {
    let mut tx = pool.begin().await?;
    staff::require(&mut tx, actor, class_id, Role::Coordinator).await?;
    // Khóa lớp để hai lần ghi danh không cùng vượt sĩ số.
    let (capacity, closed): (i32, bool) = sqlx::query_as(
        "select capacity, kind = 'self_paced'
                  and (now() at time zone 'Asia/Ho_Chi_Minh')::date not between starts_on and ends_on
         from classes where id = $1 for no key update",
    )
    .bind(class_id)
    .fetch_one(&mut *tx)
    .await?;
    let mut added = 0;
    for learner in learners {
        let user = account::ensure_user(&mut tx, &learner.email, &learner.full_name).await?;
        sqlx::query("insert into memberships (user_id, role) values ($1, 'learner') on conflict do nothing")
            .bind(user.id)
            .execute(&mut *tx)
            .await?;
        added += sqlx::query(
            "insert into enrollments (class_id, user_id) values ($1, $2) on conflict (class_id, user_id) do nothing",
        )
        .bind(class_id)
        .bind(user.id)
        .execute(&mut *tx)
        .await?
        .rows_affected() as usize;
    }
    if added > 0 {
        // Lớp tự học chỉ nhận người mới trong thời gian ghi danh.
        if closed {
            return Err(StoreError::Conflict);
        }
        let enrolled: i64 = sqlx::query_scalar("select count(*) from enrollments where class_id = $1")
            .bind(class_id)
            .fetch_one(&mut *tx)
            .await?;
        if enrolled > i64::from(capacity) {
            return Err(StoreError::ClassFull);
        }
        let detail = json!({ "added": added });
        audit::record(&mut tx, Some(actor), None, "class.enrolled", "class", &class_id.to_string(), detail).await?;
    }
    tx.commit().await?;
    Ok(Enrolled { added, already: learners.len() - added })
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
