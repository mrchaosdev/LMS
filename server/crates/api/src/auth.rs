use axum::{extract::{FromRef, FromRequestParts}, http::{header, request::Parts}};
use lms_store::{PgPool, session};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::Problem;

/// Người đang đăng nhập. Handler nào nhận kiểu này thì bắt buộc có phiên hợp lệ.
pub struct CurrentUser(pub Uuid);

impl<S> FromRequestParts<S> for CurrentUser
where
    PgPool: FromRef<S>,
    S: Send + Sync,
{
    type Rejection = Problem;

    async fn from_request_parts(parts: &mut Parts, state: &S) -> Result<Self, Problem> {
        let token = parts
            .headers
            .get_all(header::COOKIE)
            .iter()
            .filter_map(|h| h.to_str().ok())
            .flat_map(|h| h.split(';'))
            .find_map(|c| c.trim().strip_prefix("__Host-lms="))
            .ok_or_else(Problem::unauthenticated)?;
        let hash = Sha256::digest(token.as_bytes());
        session::user_for_token(&PgPool::from_ref(state), &hash[..])
            .await?
            .map(CurrentUser)
            .ok_or_else(Problem::unauthenticated)
    }
}
