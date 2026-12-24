//! Tải tệp lên và đọc từ máy chủ nội dung.
use axum::{
    body::Body,
    http::{HeaderMap, Method, Request, StatusCode, header},
};
use http_body_util::BodyExt;
use serde_json::Value;
use tower::ServiceExt;

use super::{ORIGIN, TestApp, TestUser};

pub const PNG: &[u8] = b"\x89PNG\r\n\x1a\nnoi-dung";
pub const PDF: &[u8] = b"%PDF-1.7\nnoi dung";

async fn send(router: axum::Router, request: Request<Body>) -> (StatusCode, HeaderMap, Vec<u8>) {
    let response = router.oneshot(request).await.expect("router");
    let (status, headers) = (response.status(), response.headers().clone());
    let bytes = response.into_body().collect().await.expect("thân").to_bytes().to_vec();
    (status, headers, bytes)
}

pub async fn upload(app: &TestApp, user: &TestUser, course: &str, kind: &str, name: &str, body: &[u8]) -> (StatusCode, Value) {
    let request = Request::builder()
        .method(Method::POST)
        .uri(format!("/api/courses/{course}/assets?kind={kind}&name={name}"))
        .header(header::COOKIE, &user.cookie)
        .header(header::ORIGIN, ORIGIN)
        .body(Body::from(body.to_vec()))
        .expect("request");
    let (status, _, bytes) = send(lms_api::router(app.state.clone()), request).await;
    (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

/// GET một liên kết ký của máy chủ nội dung, kèm `Range` nếu có.
pub async fn fetch(app: &TestApp, url: &str, range: Option<&str>) -> (StatusCode, HeaderMap, Vec<u8>) {
    let path = url.strip_prefix(&app.state.config.content_origin).expect("tên miền nội dung");
    let mut request = Request::builder().uri(path);
    if let Some(range) = range {
        request = request.header(header::RANGE, range);
    }
    send(lms_api::content_router(app.state.clone()), request.body(Body::empty()).expect("request")).await
}

/// GET một tệp từ API.
pub async fn download(app: &TestApp, user: &TestUser, path: &str) -> (StatusCode, Vec<u8>) {
    let request = Request::builder().uri(path).header(header::COOKIE, &user.cookie);
    let (status, _, bytes) = send(lms_api::router(app.state.clone()), request.body(Body::empty()).expect("request")).await;
    (status, bytes)
}
