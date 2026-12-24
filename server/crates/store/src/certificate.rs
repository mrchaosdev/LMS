//! Chứng chỉ: tra cứu công khai, thu hồi và dữ liệu cho thư báo.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, audit};

/// Đúng các trường hợp đồng cho phép công khai. Không email, không điểm.
async fn public_view(db: &mut PgConnection, code: &str) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!(
        "select jsonb_build_object('publicCode', t.public_code, 'status', t.status, 'fullName', u.full_name,
                'courseTitle', co.title, 'expiresOn', t.expires_on, 'issuedAt', ",
        utc!("t.issued_at"),
        ")
         from certificates t
         join enrollments e on e.id = t.enrollment_id
         join users u on u.id = e.user_id
         join classes cl on cl.id = e.class_id
         join course_versions v on v.id = cl.version_id
         join courses co on co.id = v.course_id
         where t.public_code = $1"
    ))
    .bind(code)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

pub async fn verify(pool: &PgPool, code: &str) -> Result<Value, StoreError> {
    public_view(&mut *pool.acquire().await?, code).await
}

pub async fn exists(pool: &PgPool, code: &str) -> Result<bool, StoreError> {
    Ok(sqlx::query_scalar("select exists (select 1 from certificates where public_code = $1)")
        .bind(code)
        .fetch_one(pool)
        .await?)
}

/// Điều phối viên của lớp đã cấp hoặc quản trị. Đã thu hồi hoặc đã thay thế thì `Conflict`.
pub async fn withdraw(pool: &PgPool, actor: Uuid, code: &str, reason: &str) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (id, valid): (Uuid, bool) = sqlx::query_as(concat!(
        "select t.id, t.status = 'valid' from certificates t join enrollments e on e.id = t.enrollment_id
         where t.public_code = $2 and ",
        is_staff!("e.class_id", "and s.role = 'coordinator'"),
        " for update of t"
    ))
    .bind(actor)
    .bind(code)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    if !valid {
        return Err(StoreError::Conflict);
    }
    sqlx::query("update certificates set status = 'withdrawn', status_reason = $2 where id = $1")
        .bind(id)
        .bind(reason)
        .execute(&mut *tx)
        .await?;
    let detail = json!({ "reason": reason });
    audit::record(&mut tx, Some(actor), None, "certificate.withdrawn", "certificate", &id.to_string(), detail).await?;
    let view = public_view(&mut tx, code).await?;
    tx.commit().await?;
    Ok(view)
}

#[derive(sqlx::FromRow)]
pub struct Notice {
    pub email: String,
    pub public_code: String,
}

/// Người nhận thư báo có chứng chỉ; `None` khi không còn gì để báo.
pub async fn notice(pool: &PgPool, enrollment_id: Uuid) -> Result<Option<Notice>, StoreError> {
    Ok(sqlx::query_as(
        "select u.email, t.public_code from certificates t
         join enrollments e on e.id = t.enrollment_id
         join users u on u.id = e.user_id
         where t.enrollment_id = $1 and t.status = 'valid' and u.disabled_at is null",
    )
    .bind(enrollment_id)
    .fetch_optional(pool)
    .await?)
}
