//! Máy chủ nội dung, chạy ở tên miền riêng. Không đọc cookie, không có đường ghi.
use axum::{
    Router,
    extract::{Path, Request, State},
    http::{HeaderValue, StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use hmac::{Hmac, KeyInit, Mac};
use lms_domain::filetype;
use lms_integrations::storage::Storage;
use lms_store::asset;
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
        .route("/f/{link}/{prefix}", get(asset_file))
        .route("/n/{link}/{prefix}", get(anonymous_file))
        .route("/player/{file}", get(player_file))
        .with_state(state)
}

fn mac(key: &[u8; 32], expires: i64, prefix: &str) -> Option<Hmac<Sha256>> {
    let mut mac = Hmac::<Sha256>::new_from_slice(key).ok()?;
    mac.update(format!("{expires}/{prefix}").as_bytes());
    Some(mac)
}

/// `<hạn>.<chữ ký>` cho `subject`.
fn signature(config: &AppConfig, subject: &str) -> Result<String, Problem> {
    let expires = OffsetDateTime::now_utc().unix_timestamp() + LINK_SECONDS;
    let mac = mac(&config.link_key, expires, subject).ok_or_else(|| Problem::internal("khóa ký sai độ dài"))?;
    let signature: String = mac.finalize().into_bytes().iter().map(|b| format!("{b:02x}")).collect();
    Ok(format!("{expires}.{signature}"))
}

/// `https://nội-dung/p/<hạn>.<chữ ký>/<tiền tố>/`, cho gói SCORM.
pub(crate) fn signed_base(config: &AppConfig, prefix: &str) -> Result<String, Problem> {
    Ok(format!("{}/p/{}/{prefix}/", config.content_origin, signature(config, prefix)?))
}

/// Chữ ký của tệp khóa học khác chủ đề với gói, nên liên kết loại này không mở được loại kia.
fn asset_subject(prefix: &str) -> String {
    format!("asset:{prefix}")
}

pub(crate) fn signed_asset(config: &AppConfig, prefix: &str) -> Result<String, Problem> {
    Ok(format!("{}/f/{}/{prefix}", config.content_origin, signature(config, &asset_subject(prefix))?))
}

/// Tệp bài nộp cho người nhận xét chéo: không kèm tên gốc, và chữ ký không đổi được sang đường có tên.
fn anonymous_subject(prefix: &str) -> String {
    format!("anonymous:{prefix}")
}

pub(crate) fn signed_anonymous(config: &AppConfig, prefix: &str) -> Result<String, Problem> {
    Ok(format!("{}/n/{}/{prefix}", config.content_origin, signature(config, &anonymous_subject(prefix))?))
}

async fn asset_file(State(state): State<AppState>, Path((link, prefix)): Path<(String, String)>, request: Request) -> Response {
    let subject = asset_subject(&prefix);
    serve(state, &link, &subject, &prefix, true, request).await
}

async fn anonymous_file(State(state): State<AppState>, Path((link, prefix)): Path<(String, String)>, request: Request) -> Response {
    let subject = anonymous_subject(&prefix);
    serve(state, &link, &subject, &prefix, false, request).await
}

async fn serve(state: AppState, link: &str, subject: &str, prefix: &str, named: bool, request: Request) -> Response {
    let now = OffsetDateTime::now_utc().unix_timestamp();
    if !link_ok(&state.config.link_key, link, subject, now) {
        return StatusCode::NOT_FOUND.into_response();
    }
    let found = match asset::served(&state.pool, prefix).await {
        Ok(Some(found)) => found,
        Ok(None) => return StatusCode::NOT_FOUND.into_response(),
        Err(e) => return Problem::from(e).into_response(),
    };
    let Some(extension) = filetype::mime_extension(&found.mime) else { return StatusCode::NOT_FOUND.into_response() };
    let storage = crate::asset::storage(&state.config);
    let Some(file) = storage.locate(prefix, &format!("file.{extension}")) else {
        return StatusCode::NOT_FOUND.into_response();
    };
    let Ok(response) = ServeFile::new(file).oneshot(request).await;
    let mut response = response.into_response();
    let how = if found.kind == "document" { "attachment" } else { "inline" };
    let disposition = match named {
        true => format!(
            "{how}; filename=\"tep.{extension}\"; filename*=UTF-8''{}",
            utf8_percent_encode(&found.file_name, SEGMENT)
        ),
        false => format!("{how}; filename=\"tep.{extension}\""),
    };
    let served = response.status().is_success();
    let headers = response.headers_mut();
    let values = [
        (header::CONTENT_TYPE, served.then_some(found.mime.as_str())),
        (header::CONTENT_DISPOSITION, served.then_some(disposition.as_str())),
        (header::ACCESS_CONTROL_ALLOW_ORIGIN, Some(state.config.app_origin.as_str())),
    ];
    for (name, value) in values {
        if let Some(Ok(value)) = value.map(HeaderValue::from_str) {
            headers.insert(name, value);
        }
    }
    let policy = "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; sandbox";
    guarded(response, policy, "private, max-age=14400")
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
