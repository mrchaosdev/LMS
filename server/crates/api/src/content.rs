//! Máy chủ nội dung, chạy ở tên miền riêng. Không đọc cookie, không có đường ghi.
use axum::{
    Router,
    extract::{Path, Request, State},
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use hmac::{Hmac, KeyInit, Mac};
use lms_integrations::storage::Storage;
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use sha2::Sha256;
use time::OffsetDateTime;
use tower::ServiceExt;
use tower_http::services::ServeFile;

use crate::{AppConfig, AppState, Problem};

const LINK_SECONDS: i64 = 4 * 3600;
/// Ký tự giữ nguyên trong một đoạn đường dẫn.
pub(crate) const SEGMENT: &AsciiSet = &NON_ALPHANUMERIC.remove(b'-').remove(b'_').remove(b'.').remove(b'~');

pub fn content_router(state: AppState) -> Router {
    Router::new()
        .route("/p/{link}/{prefix}/{*path}", get(package_file))
        .route("/player/{file}", get(player_file))
        .with_state(state)
}

fn mac(key: &[u8; 32], expires: i64, prefix: &str) -> Option<Hmac<Sha256>> {
    let mut mac = Hmac::<Sha256>::new_from_slice(key).ok()?;
    mac.update(format!("{expires}/{prefix}").as_bytes());
    Some(mac)
}

/// `https://nội-dung/p/<hạn>.<chữ ký>/<tiền tố>/`
pub(crate) fn signed_base(config: &AppConfig, prefix: &str) -> Result<String, Problem> {
    let expires = OffsetDateTime::now_utc().unix_timestamp() + LINK_SECONDS;
    let mac = mac(&config.link_key, expires, prefix).ok_or_else(|| Problem::internal("khóa ký sai độ dài"))?;
    let signature: String = mac.finalize().into_bytes().iter().map(|b| format!("{b:02x}")).collect();
    Ok(format!("{}/p/{expires}.{signature}/{prefix}/", config.content_origin))
}

/// Như `signed_base`, trỏ thẳng tới một tệp của tiền tố.
pub(crate) fn signed_file(config: &AppConfig, prefix: &str, name: &str) -> Result<String, Problem> {
    Ok(format!("{}{}", signed_base(config, prefix)?, utf8_percent_encode(name, SEGMENT)))
}

fn link_ok(key: &[u8; 32], link: &str, prefix: &str, now: i64) -> bool {
    let Some((expires, signature)) = link.split_once('.') else { return false };
    let Ok(expires) = expires.parse::<i64>() else { return false };
    if signature.len() != 64 || !signature.bytes().all(|b| b.is_ascii_hexdigit()) {
        return false;
    }
    let bytes: Option<Vec<u8>> = (0..64).step_by(2).map(|i| u8::from_str_radix(&signature[i..i + 2], 16).ok()).collect();
    match (mac(key, expires, prefix), bytes) {
        (Some(mac), Some(bytes)) => expires > now && mac.verify_slice(&bytes).is_ok(),
        _ => false,
    }
}

async fn package_file(State(state): State<AppState>, Path((link, prefix, path)): Path<(String, String, String)>, request: Request) -> Response {
    let now = OffsetDateTime::now_utc().unix_timestamp();
    if !link_ok(&state.config.link_key, &link, &prefix, now) {
        return StatusCode::NOT_FOUND.into_response();
    }
    let Some(file) = Storage::new(&state.config.storage_dir).locate(&prefix, &path) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let Ok(response) = ServeFile::new(file).oneshot(request).await;
    // Bài soạn bằng công cụ thường cần script nội tuyến và eval. Chỉ cho nói chuyện với chính tên miền này.
    let policy = format!(
        "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:; form-action 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self' {}",
        state.config.app_origin
    );
    guarded(response.into_response(), &policy, "private, max-age=14400")
}

async fn player_file(State(state): State<AppState>, Path(file): Path<String>) -> Response {
    let kind = match file.as_str() {
        "frame.html" => "text/html; charset=utf-8",
        "frame.js" => "text/javascript; charset=utf-8",
        _ => return StatusCode::NOT_FOUND.into_response(),
    };
    let Ok(text) = tokio::fs::read_to_string(state.config.player_dir.join(&file)).await else {
        tracing::error!(file, "thiếu tệp trình chạy, cần build scorm/player");
        return StatusCode::NOT_FOUND.into_response();
    };
    let text = if file == "frame.html" { text.replace("__LMS_APP_ORIGIN__", &state.config.app_origin) } else { text };
    let policy = format!("default-src 'none'; script-src 'self'; frame-src 'self'; base-uri 'none'; frame-ancestors {}", state.config.app_origin);
    guarded(([(header::CONTENT_TYPE, kind)], text).into_response(), &policy, "no-cache")
}

fn guarded(mut response: Response, policy: &str, cache: &'static str) -> Response {
    let Ok(policy) = HeaderValue::from_str(policy) else {
        return StatusCode::INTERNAL_SERVER_ERROR.into_response();
    };
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_SECURITY_POLICY, policy);
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    headers.insert(header::REFERRER_POLICY, HeaderValue::from_static("no-referrer"));
    headers.insert(header::CACHE_CONTROL, HeaderValue::from_static(cache));
    response
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn link_is_bound_to_prefix_and_time() {
        let key = [1; 32];
        let sign = |e: i64, p: &str| {
            let bytes = mac(&key, e, p).map(|m| m.finalize().into_bytes()).unwrap_or_default();
            format!("{e}.{}", bytes.iter().map(|b| format!("{b:02x}")).collect::<String>())
        };
        assert!(link_ok(&key, &sign(100, "a"), "a", 99));
        assert!(!link_ok(&key, &sign(100, "a"), "a", 100));
        assert!(!link_ok(&key, &sign(100, "a"), "b", 99));
        assert!(!link_ok(&[2; 32], &sign(100, "a"), "a", 99));
        assert!(!link_ok(&key, &sign(100, "a").replacen("100", "900", 1), "a", 99));
    }
}
