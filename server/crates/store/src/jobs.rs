//! Hàng việc nền. Xếp việc trong transaction của thay đổi; tác vụ nền lấy bằng `skip locked`.
use serde_json::Value;
use sqlx::{PgConnection, PgPool};

use crate::StoreError;

pub const PASSWORD_SETUP: &str = "password_setup";
pub const PASSWORD_RESET: &str = "password_reset";
/// `payload`: `{enrollment_id}`.
pub const CERTIFICATE_ISSUED: &str = "certificate_issued";
/// `payload`: `{registration_id}`.
pub const REGISTRATION_RECEIVED: &str = "registration_received";
/// `payload`: `{seat_id}`.
pub const SEAT_INVITATION: &str = "seat_invitation";
/// `payload`: `{enrollment_id, event, startsAt?, endsAt?, venue?}`.
pub const CLASS_NOTICE: &str = "class_notice";
/// `payload`: `{version_id, user_id, published, comment}`.
pub const VERSION_REVIEWED: &str = "version_reviewed";
/// `payload`: `{certificate_id}`.
pub const RECERTIFICATION_DUE: &str = "recertification_due";
/// `payload`: `{enrollment_id}`.
pub const SURVEY_REMINDER: &str = "survey_reminder";
/// `payload`: `{submission_id}`.
pub const SUBMISSION_REVIEWED: &str = "submission_reviewed";
/// `payload`: `{request_id}`.
pub const REQUEST_HANDLED: &str = "request_handled";
pub const MAX_TRIES: i32 = 8;

#[derive(sqlx::FromRow)]
pub struct Job {
    pub id: i64,
    pub kind: String,
    pub payload: Value,
}

pub async fn enqueue(db: &mut PgConnection, kind: &str, payload: Value) -> Result<(), StoreError> {
    sqlx::query("insert into jobs (kind, payload) values ($1, $2)").bind(kind).bind(payload).execute(db).await?;
    Ok(())
}

/// Như `enqueue` cho nhiều việc cùng loại, trong một lệnh.
pub async fn enqueue_each(db: &mut PgConnection, kind: &str, payloads: Vec<Value>) -> Result<(), StoreError> {
    sqlx::query("insert into jobs (kind, payload) select $1, p from unnest($2::jsonb[]) p")
        .bind(kind)
        .bind(payloads)
        .execute(db)
        .await?;
    Ok(())
}

/// Lấy một việc đến hạn thuộc các loại `kinds` và khóa nó 5 phút.
/// Thư đặt lại mật khẩu đi trước, vì có người đang chờ.
pub async fn claim(pool: &PgPool, kinds: &[&str]) -> Result<Option<Job>, StoreError> {
    Ok(sqlx::query_as(
        "update jobs set tries = tries + 1, locked_until = now() + interval '5 minutes'
         where id = (select id from jobs
                     where done_at is null and kind = any($1) and run_at <= now() and tries < $2
                       and (locked_until is null or locked_until < now())
                     order by kind <> 'password_reset', run_at, id for update skip locked limit 1)
         returning id, kind, payload",
    )
    .bind(kinds)
    .bind(MAX_TRIES)
    .fetch_optional(pool)
    .await?)
}

pub async fn done(pool: &PgPool, id: i64) -> Result<(), StoreError> {
    sqlx::query("update jobs set done_at = now(), locked_until = null, last_error = null where id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

/// Lùi giờ thử lại, mỗi lần gấp đôi, bắt đầu 1 phút. `error` không được chứa dữ liệu cá nhân.
pub async fn failed(pool: &PgPool, id: i64, error: &str) -> Result<(), StoreError> {
    sqlx::query(
        "update jobs set locked_until = null, last_error = $2,
           run_at = now() + make_interval(secs => 30 * power(2, tries))
         where id = $1",
    )
    .bind(id)
    .bind(error)
    .execute(pool)
    .await?;
    Ok(())
}
