use sqlx::PgPool;
use uuid::Uuid;

use crate::StoreError;

/// Tìm người dùng từ SHA-256 của token phiên.
pub async fn user_for_token(pool: &PgPool, token_hash: &[u8]) -> Result<Option<Uuid>, StoreError> {
    Ok(sqlx::query_scalar(
        "select s.user_id from sessions s join users u on u.id = s.user_id
         where s.token_hash = $1 and s.expires_at > now() and u.disabled_at is null",
    )
    .bind(token_hash)
    .fetch_optional(pool)
    .await?)
}
