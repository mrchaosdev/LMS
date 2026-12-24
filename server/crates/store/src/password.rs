//! Token đặt mật khẩu và quên mật khẩu.
use serde_json::json;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{StoreError, audit, jobs, session};

/// Xếp thư đặt lại nếu email thuộc một tài khoản chưa khóa. Không báo có hay không.
pub async fn request_reset(pool: &PgPool, email: &str) -> Result<(), StoreError> {
    sqlx::query(
        "insert into jobs (kind, payload)
         select $2, jsonb_build_object('user_id', id) from users
         where lower(email) = lower($1) and disabled_at is null",
    )
    .bind(email)
    .bind(jobs::PASSWORD_RESET)
    .execute(pool)
    .await?;
    Ok(())
}

/// Email người nhận; `None` khi tài khoản không còn dùng được.
pub async fn recipient(pool: &PgPool, user_id: Uuid) -> Result<Option<String>, StoreError> {
    Ok(sqlx::query_scalar("select email from users where id = $1 and disabled_at is null")
        .bind(user_id)
        .fetch_optional(pool)
        .await?)
}

pub async fn add_token(pool: &PgPool, user_id: Uuid, token_hash: &[u8], seconds: i32) -> Result<(), StoreError> {
    sqlx::query(
        "insert into password_tokens (token_hash, user_id, expires_at)
         values ($1, $2, now() + make_interval(secs => $3))",
    )
    .bind(token_hash)
    .bind(user_id)
    .bind(seconds)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn is_live(pool: &PgPool, token_hash: &[u8]) -> Result<bool, StoreError> {
    Ok(sqlx::query_scalar(
        "select exists (select 1 from password_tokens t join users u on u.id = t.user_id
         where t.token_hash = $1 and t.used_at is null and t.expires_at > now() and u.disabled_at is null)",
    )
    .bind(token_hash)
    .fetch_one(pool)
    .await?)
}

/// Dùng token, đổi mật khẩu, xóa mọi phiên. Trả email để xóa bộ đếm đăng nhập sai.
pub async fn consume(pool: &PgPool, token_hash: &[u8], password_hash: &str) -> Result<String, StoreError> {
    let mut tx = pool.begin().await?;
    let user_id: Uuid = sqlx::query_scalar(
        "update password_tokens set used_at = now()
         where token_hash = $1 and used_at is null and expires_at > now() returning user_id",
    )
    .bind(token_hash)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    let email: String =
        sqlx::query_scalar("update users set password_hash = $2 where id = $1 and disabled_at is null returning email")
            .bind(user_id)
            .bind(password_hash)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or(StoreError::NotFound)?;
    sqlx::query("update password_tokens set used_at = now() where user_id = $1 and used_at is null")
        .bind(user_id)
        .execute(&mut *tx)
        .await?;
    session::delete_all(&mut *tx, user_id).await?;
    let id = user_id.to_string();
    audit::record(&mut tx, Some(user_id), None, "user.password_set", "user", &id, json!({})).await?;
    tx.commit().await?;
    Ok(email)
}
