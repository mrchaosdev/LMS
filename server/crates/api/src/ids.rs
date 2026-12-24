//! Mã trên URL. Mã sai dạng cũng là "không tìm thấy", không phải lỗi 400 của khung.
use axum::{extract::{FromRequestParts, Path}, http::request::Parts};
use lms_store::StoreError;
use serde::de::DeserializeOwned;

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
