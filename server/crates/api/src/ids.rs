//! Mã trên URL. Mã sai dạng cũng là "không tìm thấy", không phải lỗi 400 của khung.
use axum::{extract::{FromRequestParts, Path}, http::{HeaderMap, request::Parts}};
use lms_store::{StoreError, idempotency};
use serde::{Serialize, de::DeserializeOwned};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::Problem;

pub struct Ids<T>(pub T);

impl<S, T> FromRequestParts<S> for Ids<T>
where
    T: DeserializeOwned + Send,
    S: Send + Sync,
{
    type Rejection = Problem;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Problem> {
        let Path(ids) = Path::<T>::from_request_parts(parts, state).await.map_err(|_| StoreError::NotFound)?;
        Ok(Self(ids))
    }
}

/// Header `Idempotency-Key` bắt buộc.
pub fn idempotency_key(headers: &HeaderMap) -> Result<Uuid, Problem> {
    headers
        .get("idempotency-key")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse().ok())
        .ok_or_else(|| Problem::invalid().with_field("Idempotency-Key", "Thiếu hoặc sai dạng."))
}

/// `content` gồm tên thao tác, đường dẫn và thân: cùng khóa mà khác một trong số đó là xung đột.
pub fn idempotent(key: Uuid, content: &impl Serialize) -> Result<idempotency::Request, Problem> {
    let bytes = serde_json::to_vec(content).map_err(Problem::internal)?;
    Ok(idempotency::Request { key, hash: Sha256::digest(bytes).into() })
}
