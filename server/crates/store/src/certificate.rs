//! Chứng chỉ: tra cứu công khai, thu hồi và dữ liệu cho thư báo.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, audit};

/// Đúng các trường hợp đồng cho phép công khai. Không email, không điểm.
async fn public_view(db: &mut PgConnection, code: &str) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!(
        "select jsonb_build_object('publicCode', t.public_code, 'status', t.status, 'fullName', t.holder_name,
                'courseTitle', co.title, 'expiresOn', t.expires_on, 'issuedAt', ",
        utc!("t.issued_at"),
        ")
         from certificates t
         join enrollments e on e.id = t.enrollment_id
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

/// Cấp lại bản sai tên: bản cũ thành `replaced`, ngày hết hạn và mốc nhắc đã gửi giữ nguyên.
/// Điều phối viên của lớp và quản trị; không tự cấp cho mình.
pub async fn reissue(pool: &PgPool, actor: Uuid, code: &str, full_name: &str, reason: &str) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (id, valid, own): (Uuid, bool, bool) = sqlx::query_as(concat!(
        "select t.id, t.status = 'valid', e.user_id = $1
         from certificates t join enrollments e on e.id = t.enrollment_id
         where t.public_code = $2 and ",
        is_staff!("e.class_id", "and s.role = 'coordinator'"),
        " for update of t"
    ))
    .bind(actor)
    .bind(code)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    if own {
        return Err(StoreError::Forbidden);
    }
    if !valid {
        return Err(StoreError::Conflict);
    }
    let new_code = replace(&mut tx, actor, id, full_name, reason).await?;
    let view = public_view(&mut tx, &new_code).await?;
    tx.commit().await?;
    Ok(view)
}

/// Bản đang hiệu lực `id` được thay bằng bản mang tên `full_name`. Người gọi đã kiểm quyền và khóa dòng.
/// Trả mã công khai mới.
pub(crate) async fn replace(
    db: &mut PgConnection,
    actor: Uuid,
    id: Uuid,
    full_name: &str,
    reason: &str,
) -> Result<String, StoreError> {
    // Một lệnh: khóa ngoại `replaced_by` chỉ kiểm khi cả hai dòng đã có.
    let (new_id, new_code): (Uuid, String) = sqlx::query_as(
        "with next as (select gen_random_uuid() as id),
         old as (update certificates t set status = 'replaced', replaced_by = next.id, status_reason = $2
                 from next where t.id = $1 returning next.id as new_id, t.enrollment_id, t.expires_on)
         insert into certificates (id, public_code, enrollment_id, issued_by, expires_on, holder_name)
         select old.new_id, replace(gen_random_uuid()::text, '-', ''), old.enrollment_id, $3, old.expires_on, $4 from old
         returning id, public_code",
    )
    .bind(id)
    .bind(reason)
    .bind(actor)
    .bind(full_name)
    .fetch_one(&mut *db)
    .await?;
    sqlx::query(
        "insert into recertification_notices (certificate_id, days_before, sent_at)
         select $2, days_before, sent_at from recertification_notices where certificate_id = $1",
    )
    .bind(id)
    .bind(new_id)
    .execute(&mut *db)
    .await?;
    let detail = json!({ "replacedBy": new_id, "reason": reason });
    audit::record(db, Some(actor), None, "certificate.reissued", "certificate", &id.to_string(), detail).await?;
    Ok(new_code)
}
