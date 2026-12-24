//! Chống gửi trùng theo `Idempotency-Key`: cùng khóa cùng nội dung trả kết quả cũ.
use serde_json::Value;
use sqlx::PgConnection;
use uuid::Uuid;

use crate::StoreError;

/// `hash` là băm của thao tác và nội dung, do `api` tính.
#[derive(Clone, Copy)]
pub struct Request {
    pub key: Uuid,
    pub hash: [u8; 32],
}

/// Xếp hàng các lần gửi cùng khóa tới hết transaction. Trả kết quả đã lưu; khác nội dung thì `Conflict`.
pub(crate) async fn replay(db: &mut PgConnection, user: Uuid, request: Request) -> Result<Option<Value>, StoreError> {
    sqlx::query("select pg_advisory_xact_lock(hashtextextended('lms.idempotency:' || $1::text || $2::text, 0))")
        .bind(user)
        .bind(request.key)
        .execute(&mut *db)
        .await?;
    let found: Option<(Vec<u8>, Value)> =
        sqlx::query_as("select request_hash, response from idempotency_keys where user_id = $1 and key = $2")
            .bind(user)
            .bind(request.key)
            .fetch_optional(db)
            .await?;
    match found {
        Some((hash, _)) if hash != request.hash => Err(StoreError::Conflict),
        found => Ok(found.map(|(_, response)| response)),
    }
}

pub(crate) async fn save(
    db: &mut PgConnection,
    user: Uuid,
    request: Request,
    status: i32,
    response: &Value,
) -> Result<(), StoreError> {
    sqlx::query(
        "insert into idempotency_keys (user_id, key, request_hash, status_code, response) values ($1, $2, $3, $4, $5)",
    )
    .bind(user)
    .bind(request.key)
    .bind(&request.hash[..])
    .bind(status)
    .bind(response)
    .execute(db)
    .await?;
    Ok(())
}
