//! Đăng nhập, đăng xuất, người đang đăng nhập.
use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::{HeaderMap, StatusCode, header},
    response::IntoResponse,
};
use lms_store::{PgPool, account, profile, session};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{
    AppState, Problem,
    auth::{CurrentUser, Next, PendingUser, cookie_hash, set_cookie, token_hash},
    crypto,
    input::full_name,
    limit,
    limit::{ClientIp, Rule},
};

pub const LOGIN_EMAIL: Rule = Rule::per_15_minutes("login_email", 10);
const LOGIN_IP: Rule = Rule::per_15_minutes("login_ip", 100);

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LoginInput {
    email: String,
    password: String,
}

/// Thân `Me` của hợp đồng.
pub async fn me_body(pool: &PgPool, user_id: Uuid, next: Next) -> Result<Json<Value>, Problem> {
    let mut me = account::profile(pool, user_id).await?;
    me["next"] = json!(next);
    Ok(Json(me))
}

pub async fn login(
    State(state): State<AppState>,
    ip: ClientIp,
    headers: HeaderMap,
    body: Result<Json<LoginInput>, JsonRejection>,
) -> Result<impl IntoResponse, Problem> {
    let pool = &state.pool;
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let email = input.email.trim();
    if email.chars().count() > 254 || email.contains('\0') || input.password.chars().count() > 128 {
        return Err(Problem::invalid());
    }
    let ip = ip.key();
    limit::take(pool, LOGIN_IP, &ip).await?;
    limit::take(pool, LOGIN_EMAIL, email).await?;

    let found = account::credentials(pool, email).await?;
    let hash = found.as_ref().and_then(|c| c.password_hash.clone());
    let correct = crypto::verify_password(input.password, hash).await?;
    let Some((user, hash)) = found
        .filter(|c| correct && !c.disabled)
        .and_then(|c| Some((c.id, c.password_hash?)))
    else {
        return Err(Problem::bad_credentials());
    };
    let token = crypto::new_token()?;
    let new_hash = token_hash(&token);
    let previous = cookie_hash(&headers);
    let previous = previous.as_ref().map(|h| &h[..]);
    if !session::create_for_password(pool, user, &hash, &new_hash, previous).await? {
        return Err(Problem::bad_credentials());
    }
    limit::refund(pool, LOGIN_IP, &ip).await?;
    limit::refund(pool, LOGIN_EMAIL, email).await?;

    let created = session::find(pool, &new_hash).await?.ok_or_else(Problem::bad_credentials)?;
    let next = Next::of(state.config.require_mfa, &created);
    let me = me_body(pool, user, next).await?;
    Ok(([(header::SET_COOKIE, set_cookie(&token))], me))
}

pub async fn me(State(pool): State<PgPool>, user: PendingUser) -> Result<Json<Value>, Problem> {
    me_body(&pool, user.id, user.next).await
}

pub async fn logout(State(pool): State<PgPool>, headers: HeaderMap) -> Result<impl IntoResponse, Problem> {
    if let Some(hash) = cookie_hash(&headers) {
        session::delete(&pool, &hash).await?;
    }
    Ok((StatusCode::NO_CONTENT, [(header::SET_COOKIE, set_cookie(""))]))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ProfileInput {
    full_name: String,
}

pub async fn update_profile(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    body: Result<Json<ProfileInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    profile::update_name(&pool, user, full_name(&input.full_name)?).await?;
    me_body(&pool, user, Next::Done).await
}
