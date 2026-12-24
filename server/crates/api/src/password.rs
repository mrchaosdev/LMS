//! Quên và đặt mật khẩu.
use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::{HeaderMap, StatusCode},
};
use lms_domain::account::{clean_email, password_ok};
use lms_store::{PgPool, password, profile, rate};
use serde::Deserialize;

use crate::{
    Problem, account::LOGIN_EMAIL, auth::{CurrentUser, cookie_hash, token_hash}, crypto, limit,
    limit::{ClientIp, Rule},
};

const FORGOT_EMAIL: Rule = Rule::per_15_minutes("forgot_email", 3);
const FORGOT_IP: Rule = Rule::per_15_minutes("forgot_ip", 20);
const RESET_IP: Rule = Rule::per_15_minutes("reset_ip", 20);
const CHANGE: Rule = Rule::per_15_minutes("change_password", 10);

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ForgotInput {
    email: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ResetInput {
    token: String,
    password: String,
}

/// Luôn 202; giới hạn tính như nhau cho email có và không có.
pub async fn forgot(
    State(pool): State<PgPool>,
    ip: ClientIp,
    body: Result<Json<ForgotInput>, JsonRejection>,
) -> Result<StatusCode, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let email = clean_email(&input.email).ok_or_else(|| Problem::invalid().with_field("email", "Email sai dạng."))?;
    limit::take(&pool, FORGOT_IP, &ip.key()).await?;
    limit::take(&pool, FORGOT_EMAIL, email).await?;
    password::request_reset(&pool, email).await?;
    Ok(StatusCode::ACCEPTED)
}

pub async fn reset(
    State(pool): State<PgPool>,
    ip: ClientIp,
    body: Result<Json<ResetInput>, JsonRejection>,
) -> Result<StatusCode, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if input.token.len() > 128 {
        return Err(Problem::invalid());
    }
    if !password_ok(&input.password) {
        return Err(Problem::invalid().with_field("password", "Mật khẩu từ 12 đến 128 ký tự."));
    }
    limit::take(&pool, RESET_IP, &ip.key()).await?;
    let token = token_hash(&input.token);
    // Kiểm trước khi băm để token rác không tốn Argon2.
    if !password::is_live(&pool, &token).await? {
        return Err(lms_store::StoreError::NotFound.into());
    }
    let hash = crypto::hash_password(input.password).await?;
    let email = password::consume(&pool, &token, &hash).await?;
    rate::clear(&pool, LOGIN_EMAIL.purpose, &email).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ChangeInput {
    current: String,
    next: String,
}

/// Đổi khi đang đăng nhập. Phiên này giữ nguyên, các phiên khác bị đóng.
pub async fn change(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    headers: HeaderMap,
    body: Result<Json<ChangeInput>, JsonRejection>,
) -> Result<StatusCode, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if !password_ok(&input.next) {
        return Err(Problem::invalid().with_field("next", "Mật khẩu từ 12 đến 128 ký tự."));
    }
    if input.current.chars().count() > 128 {
        return Err(Problem::invalid());
    }
    let session = cookie_hash(&headers).ok_or_else(Problem::unauthenticated)?;
    let subject = user.to_string();
    limit::take(&pool, CHANGE, &subject).await?;
    let wrong = || Problem::invalid().with_field("current", "Mật khẩu hiện tại không đúng.");
    let stored = profile::password_hash(&pool, user).await?;
    if !crypto::verify_password(input.current, stored.clone()).await? {
        return Err(wrong());
    }
    let stored = stored.ok_or_else(wrong)?;
    let hash = crypto::hash_password(input.next).await?;
    profile::change_password(&pool, user, &stored, &hash, &session).await?;
    limit::refund(&pool, CHANGE, &subject).await?;
    Ok(StatusCode::NO_CONTENT)
}
