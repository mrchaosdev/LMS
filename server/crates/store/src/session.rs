//! Phiên đăng nhập. Database chỉ giữ SHA-256 của token.
use sqlx::{PgExecutor, PgPool};
use uuid::Uuid;

use crate::StoreError;

pub const LIFETIME_SECONDS: i32 = 12 * 3600;

#[derive(Debug, sqlx::FromRow)]
pub struct Session {
    pub user_id: Uuid,
    /// Phiên đã qua bước mã 6 số.
    pub mfa_verified: bool,
    pub mfa_enabled: bool,
    /// Vai trò bắt buộc xác thực hai lớp.
    pub privileged: bool,
}

/// Phiên còn hạn của tài khoản chưa khóa.
pub async fn find(pool: &PgPool, token_hash: &[u8]) -> Result<Option<Session>, StoreError> {
    Ok(sqlx::query_as(
        "select s.user_id, s.mfa_at is not null as mfa_verified, u.mfa_enabled_at is not null as mfa_enabled,
                exists (select 1 from memberships m
                        where m.user_id = u.id and m.role in ('admin','finance','coordinator')) as privileged
         from sessions s join users u on u.id = s.user_id
         where s.token_hash = $1 and s.expires_at > now() and u.disabled_at is null",
    )
    .bind(token_hash)
    .fetch_optional(pool)
    .await?)
}

/// Tạo phiên đã qua mã 6 số. Gọi trong transaction kiểm mã.
pub(crate) async fn create_verified(
    db: impl PgExecutor<'_>,
    user_id: Uuid,
    token_hash: &[u8],
) -> Result<(), StoreError> {
    sqlx::query(
        "insert into sessions (token_hash, user_id, mfa_at, expires_at)
         values ($1, $2, now(), now() + make_interval(secs => $3))",
    )
    .bind(token_hash)
    .bind(user_id)
    .bind(LIFETIME_SECONDS)
    .execute(db)
    .await?;
    Ok(())
}

/// Phiên sau khi đúng mật khẩu. Không tạo nếu mật khẩu vừa đổi hoặc tài khoản vừa khóa.
pub async fn create_for_password(
    pool: &PgPool,
    user_id: Uuid,
    password_hash: &str,
    token_hash: &[u8],
    previous: Option<&[u8]>,
) -> Result<bool, StoreError> {
    let mut tx = pool.begin().await?;
    if let Some(previous) = previous {
        delete(&mut *tx, previous).await?;
    }
    let created = sqlx::query(
        "insert into sessions (token_hash, user_id, expires_at)
         select $1, id, now() + make_interval(secs => $4) from users
         where id = $2 and password_hash = $3 and disabled_at is null
         for share",
    )
    .bind(token_hash)
    .bind(user_id)
    .bind(password_hash)
    .bind(LIFETIME_SECONDS)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    tx.commit().await?;
    Ok(created == 1)
}

pub async fn delete(db: impl PgExecutor<'_>, token_hash: &[u8]) -> Result<(), StoreError> {
    sqlx::query("delete from sessions where token_hash = $1").bind(token_hash).execute(db).await?;
    Ok(())
}

pub(crate) async fn delete_all(db: impl PgExecutor<'_>, user_id: Uuid) -> Result<(), StoreError> {
    sqlx::query("delete from sessions where user_id = $1").bind(user_id).execute(db).await?;
    Ok(())
}

/// Xóa phiên và token đặt mật khẩu đã quá hạn, cùng các bộ đếm tần suất cũ.
pub async fn purge_expired(pool: &PgPool) -> Result<(), StoreError> {
    sqlx::query("delete from sessions where expires_at < now()").execute(pool).await?;
    sqlx::query("delete from password_tokens where expires_at < now()").execute(pool).await?;
    sqlx::query("delete from rate_limits where window_start < now() - interval '1 day'").execute(pool).await?;
    Ok(())
}
