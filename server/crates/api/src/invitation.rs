//! Xem và nhận thư mời. Không cần đăng nhập; giới hạn theo IP.
use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::StatusCode,
};
use lms_domain::account::password_ok;
use lms_store::{PgPool, invitation};
use serde::Deserialize;
use serde_json::Value;

use crate::{
    Problem, auth::token_hash, crypto, limit,
    limit::{ClientIp, Rule},
};

// Cả công ty thường nhận thư cùng lúc qua một IP. Token ngẫu nhiên và được kiểm trước khi băm mật khẩu.
const LOOKUP: Rule = Rule::per_15_minutes("invitation_lookup", 1200);
const ACCEPT: Rule = Rule::per_15_minutes("invitation_accept", 600);

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LookupInput {
    token: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AcceptInput {
    token: String,
    password: Option<String>,
}

fn hashed(token: &str) -> Result<[u8; 32], Problem> {
    if token.len() > 128 {
        return Err(Problem::invalid());
    }
    Ok(token_hash(token))
}

pub async fn lookup(
    State(pool): State<PgPool>,
    ip: ClientIp,
    body: Result<Json<LookupInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    limit::take(&pool, LOOKUP, &ip.key()).await?;
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    Ok(Json(invitation::lookup(&pool, &hashed(&input.token)?).await?))
}

pub async fn accept(
    State(pool): State<PgPool>,
    ip: ClientIp,
    body: Result<Json<AcceptInput>, JsonRejection>,
) -> Result<StatusCode, Problem> {
    limit::take(&pool, ACCEPT, &ip.key()).await?;
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let token = hashed(&input.token)?;
    // Kiểm trước khi băm để token rác không tốn Argon2.
    let found = invitation::lookup(&pool, &token).await?;
    let hash = if found["needsPassword"] == true {
        let password = input
            .password
            .filter(|p| password_ok(p))
            .ok_or_else(|| Problem::invalid().with_field("password", "Mật khẩu từ 12 đến 128 ký tự."))?;
        Some(crypto::hash_password(password).await?)
    } else {
        None
    };
    invitation::accept(&pool, &token, hash.as_deref()).await?;
    Ok(StatusCode::NO_CONTENT)
}
