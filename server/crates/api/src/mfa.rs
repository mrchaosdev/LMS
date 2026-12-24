//! Xác thực hai lớp bằng TOTP.
use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::header,
    response::IntoResponse,
};
use lms_domain::base32;
use lms_store::{PgPool, account, mfa};
use percent_encoding::{NON_ALPHANUMERIC, utf8_percent_encode};
use qrcode::{QrCode, render::svg};
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;

use crate::{
    AppState, Problem,
    account::me_body,
    auth::{Next, PendingUser, set_cookie, token_hash},
    crypto, limit,
    limit::Rule,
    totp,
};

const ATTEMPTS: Rule = Rule::per_15_minutes("mfa", 10);
const ISSUER: &str = "LMS TÜV NORD";

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CodeInput {
    code: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Setup {
    secret: String,
    otpauth_url: String,
    qr_svg: String,
}

pub async fn setup(State(state): State<AppState>, user: PendingUser) -> Result<Json<Setup>, Problem> {
    if user.mfa_enabled {
        return Err(Problem::conflict());
    }
    let key = crypto::random::<20>()?;
    let sealed = crypto::seal(&state.config.secret_key, user.id, &key)?;
    mfa::set_pending_secret(&state.pool, user.id, &sealed).await?;

    let profile = account::profile(&state.pool, user.id).await?;
    let email = profile["email"].as_str().unwrap_or_default();
    let secret = base32::encode(&key);
    let issuer = utf8_percent_encode(ISSUER, NON_ALPHANUMERIC).to_string();
    let label = utf8_percent_encode(email, NON_ALPHANUMERIC);
    let otpauth_url = format!(
        "otpauth://totp/{issuer}:{label}?secret={secret}&issuer={issuer}&algorithm=SHA1&digits=6&period=30"
    );
    let image = QrCode::new(otpauth_url.as_bytes())
        .map_err(Problem::internal)?
        .render::<svg::Color>()
        .min_dimensions(200, 200)
        .build();
    let qr_svg = format!("data:image/svg+xml,{}", utf8_percent_encode(&image, NON_ALPHANUMERIC));
    Ok(Json(Setup { secret, otpauth_url, qr_svg }))
}

pub async fn verify(
    State(state): State<AppState>,
    user: PendingUser,
    body: Result<Json<CodeInput>, JsonRejection>,
) -> Result<impl IntoResponse, Problem> {
    finish(state, user, body, true).await
}

pub async fn confirm(
    State(state): State<AppState>,
    user: PendingUser,
    body: Result<Json<CodeInput>, JsonRejection>,
) -> Result<impl IntoResponse, Problem> {
    finish(state, user, body, false).await
}

/// `enabled`: trạng thái tài khoản mà đường dẫn yêu cầu (nhập mã hay bật lần đầu).
async fn finish(
    state: AppState,
    user: PendingUser,
    body: Result<Json<CodeInput>, JsonRejection>,
    enabled: bool,
) -> Result<impl IntoResponse + use<>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if input.code.len() != 6 || !input.code.bytes().all(|b| b.is_ascii_digit()) {
        return Err(wrong_code());
    }
    let pool: &PgPool = &state.pool;
    let stored = mfa::secret(pool, user.id).await?;
    let sealed = stored.encrypted.filter(|_| stored.enabled == enabled).ok_or_else(Problem::conflict)?;

    let subject = user.id.to_string();
    limit::take(pool, ATTEMPTS, &subject).await?;
    let key = crypto::open(&state.config.secret_key, user.id, &sealed)?;
    let now = OffsetDateTime::now_utc().unix_timestamp();
    let step = totp::matching_step(&key, &input.code, now).ok_or_else(wrong_code)?;

    let token = crypto::new_token()?;
    let new_token = token_hash(&token);
    let rotation = mfa::Rotation { user_id: user.id, old_token: &user.token_hash, new_token: &new_token, step };
    if enabled {
        if !mfa::verify(pool, &rotation).await? {
            return Err(wrong_code());
        }
    } else {
        mfa::enable(pool, &rotation, &sealed).await?;
    }
    limit::refund(pool, ATTEMPTS, &subject).await?;
    let me = me_body(pool, user.id, Next::Done).await?;
    Ok(([(header::SET_COOKIE, set_cookie(&token))], me))
}

fn wrong_code() -> Problem {
    Problem::invalid().with_field("code", "Mã không đúng hoặc đã dùng. Đợi mã mới rồi thử lại.")
}
