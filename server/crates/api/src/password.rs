//! Quên và đặt mật khẩu.
use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::StatusCode,
};
use lms_domain::account::{clean_email, password_ok};
use lms_store::{PgPool, password, rate};
use serde::Deserialize;

use crate::{
    Problem, account::LOGIN_EMAIL, auth::token_hash, crypto, limit,
    limit::{ClientIp, Rule},
};

const FORGOT_EMAIL: Rule = Rule::per_15_minutes("forgot_email", 3);
const FORGOT_IP: Rule = Rule::per_15_minutes("forgot_ip", 20);
const RESET_IP: Rule = Rule::per_15_minutes("reset_ip", 20);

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
