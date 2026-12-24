//! Chống CSRF: lệnh ghi phải đến từ đúng origin của ứng dụng.
use axum::{extract::{Request, State}, http::{Method, header}, middleware::Next, response::{IntoResponse, Response}};

use crate::{AppState, Problem};

pub async fn require_app_origin(State(state): State<AppState>, request: Request, next: Next) -> Response {
    let writes = matches!(*request.method(), Method::POST | Method::PUT | Method::PATCH | Method::DELETE);
    let allowed = request
        .headers()
        .get(header::ORIGIN)
        .is_some_and(|o| o.as_bytes() == state.config.app_origin.as_bytes());
    if writes && !allowed {
        return Problem::forbidden().into_response();
    }
    next.run(request).await
}
