//! Khóa TOTP (đã mã hóa) và các lệnh đổi phiên sau khi đúng mã.
use serde_json::json;
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, audit, session};

#[derive(sqlx::FromRow)]
pub struct Secret {
    pub encrypted: Option<Vec<u8>>,
    pub enabled: bool,
}

pub async fn secret(pool: &PgPool, user_id: Uuid) -> Result<Secret, StoreError> {
    sqlx::query_as(
        "select mfa_secret_encrypted as encrypted, mfa_enabled_at is not null as enabled from users where id = $1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)
}

/// Đặt khóa mới. Đã bật thì `Conflict`.
pub async fn set_pending_secret(pool: &PgPool, user_id: Uuid, encrypted: &[u8]) -> Result<(), StoreError> {
    let rows =
        sqlx::query("update users set mfa_secret_encrypted = $2 where id = $1 and mfa_enabled_at is null")
            .bind(user_id)
            .bind(encrypted)
            .execute(pool)
            .await?
            .rows_affected();
    (rows == 1).then_some(()).ok_or(StoreError::Conflict)
}

pub struct Rotation<'a> {
    pub user_id: Uuid,
    pub old_token: &'a [u8],
    pub new_token: &'a [u8],
    /// Bước TOTP của mã vừa nhập.
    pub step: i64,
}

/// Dùng một mã cho tài khoản đã bật. `false` khi mã đã dùng rồi.
pub async fn verify(pool: &PgPool, r: &Rotation<'_>) -> Result<bool, StoreError> {
    let mut tx = pool.begin().await?;
    let rows = sqlx::query(
        "update users set mfa_last_step = $2 where id = $1 and mfa_enabled_at is not null and mfa_last_step < $2",
    )
    .bind(r.user_id)
    .bind(r.step)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if rows != 1 {
        return Ok(false);
    }
    rotate(&mut tx, r).await?;
    tx.commit().await?;
    Ok(true)
}

/// Bật xác thực hai lớp với đúng khóa đã kiểm mã. Khóa đã đổi hoặc đã bật thì `Conflict`.
pub async fn enable(pool: &PgPool, r: &Rotation<'_>, checked_secret: &[u8]) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let rows = sqlx::query(
        "update users set mfa_enabled_at = now(), mfa_last_step = $2
         where id = $1 and mfa_enabled_at is null and mfa_secret_encrypted = $3",
    )
    .bind(r.user_id)
    .bind(r.step)
    .bind(checked_secret)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if rows != 1 {
        return Err(StoreError::Conflict);
    }
    rotate(&mut tx, r).await?;
    let id = r.user_id.to_string();
    audit::record(&mut tx, Some(r.user_id), None, "user.mfa_enabled", "user", &id, json!({})).await?;
    tx.commit().await?;
    Ok(())
}

/// Đổi token. Phiên cũ đã bị thu hồi thì không tạo phiên mới.
async fn rotate(db: &mut PgConnection, r: &Rotation<'_>) -> Result<(), StoreError> {
    let rows = sqlx::query("delete from sessions where token_hash = $1 and user_id = $2")
        .bind(r.old_token)
        .bind(r.user_id)
        .execute(&mut *db)
        .await?
        .rows_affected();
    if rows != 1 {
        return Err(StoreError::NotFound);
    }
    session::create_verified(db, r.user_id, r.new_token).await
}
