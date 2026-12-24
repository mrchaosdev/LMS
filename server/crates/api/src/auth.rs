//! Phiên từ cookie. `CurrentUser` đã đủ bước xác thực; `PendingUser` còn có thể thiếu mã 6 số.
use axum::{
    extract::FromRequestParts,
    http::{HeaderMap, header, request::Parts},
};
use lms_store::{account, session};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::{AppState, Problem};

const COOKIE: &str = "__Host-lms";

/// Người đang đăng nhập. Handler nào nhận kiểu này thì bắt buộc có phiên hợp lệ, đủ hai lớp nếu cần.
pub struct CurrentUser(pub Uuid);

/// Người đã qua mật khẩu. Chỉ dùng cho `/auth/*`.
pub struct PendingUser {
    pub id: Uuid,
    pub token_hash: [u8; 32],
    pub next: Next,
    pub mfa_enabled: bool,
}

/// Bước còn thiếu của phiên.
#[derive(Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Next {
    Done,
    Mfa,
    MfaSetup,
}

impl Next {
    /// `required` là cấu hình `require_mfa`: tắt thì mật khẩu là đủ, kể cả người đã bật mã 6 số.
    pub fn of(required: bool, session: &session::Session) -> Self {
        match (session.mfa_verified || !required, session.mfa_enabled, session.privileged) {
            (false, true, _) => Self::Mfa,
            (false, false, true) => Self::MfaSetup,
            _ => Self::Done,
        }
    }
}

/// Quản trị đã đủ xác thực. Người khác nhận 404.
pub struct Admin(pub Uuid);

pub fn token_hash(token: &str) -> [u8; 32] {
    Sha256::digest(token.as_bytes()).into()
}

pub fn cookie_hash(headers: &HeaderMap) -> Option<[u8; 32]> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|h| h.to_str().ok())
        .flat_map(|h| h.split(';'))
        .find_map(|c| c.trim().strip_prefix(COOKIE)?.strip_prefix('='))
        .map(token_hash)
}

/// Giá trị `Set-Cookie`. Token rỗng thì xóa cookie.
pub fn set_cookie(token: &str) -> String {
    let age = if token.is_empty() { 0 } else { session::LIFETIME_SECONDS };
    format!("{COOKIE}={token}; Path=/; Max-Age={age}; Secure; HttpOnly; SameSite=Lax")
}

impl FromRequestParts<AppState> for PendingUser
{
    type Rejection = Problem;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Problem> {
        let hash = cookie_hash(&parts.headers).ok_or_else(Problem::unauthenticated)?;
        let found = session::find(&state.pool, &hash)
            .await?
            .ok_or_else(Problem::unauthenticated)?;
        Ok(Self {
            id: found.user_id,
            token_hash: hash,
            next: Next::of(state.config.require_mfa, &found),
            mfa_enabled: found.mfa_enabled,
        })
    }
}

impl FromRequestParts<AppState> for CurrentUser
{
    type Rejection = Problem;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Problem> {
        let user = PendingUser::from_request_parts(parts, state).await?;
        if user.next != Next::Done {
            return Err(Problem::mfa_required());
        }
        Ok(Self(user.id))
    }
}

impl FromRequestParts<AppState> for Admin
{
    type Rejection = Problem;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Problem> {
        let CurrentUser(id) = CurrentUser::from_request_parts(parts, state).await?;
        if !account::is_admin(&state.pool, id).await? {
            return Err(lms_store::StoreError::NotFound.into());
        }
        Ok(Self(id))
    }
}
