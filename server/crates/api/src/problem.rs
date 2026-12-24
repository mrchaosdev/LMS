use axum::{Json, http::{StatusCode, header}, response::{IntoResponse, Response}};
use lms_store::StoreError;
use serde_json::json;

/// Lỗi trả cho trình duyệt. Chi tiết nội bộ chỉ ghi vào log.
#[derive(Debug)]
pub struct Problem {
    status: StatusCode,
    code: &'static str,
    title: &'static str,
}

impl Problem {
    const fn new(status: StatusCode, code: &'static str, title: &'static str) -> Self {
        Self { status, code, title }
    }
    pub const fn unauthenticated() -> Self {
        Self::new(StatusCode::UNAUTHORIZED, "unauthenticated", "Phiên đã hết hạn. Đăng nhập lại để tiếp tục.")
    }
    pub const fn forbidden() -> Self {
        Self::new(StatusCode::FORBIDDEN, "forbidden", "Bạn không được thực hiện thao tác này.")
    }
    pub const fn invalid() -> Self {
        Self::new(StatusCode::UNPROCESSABLE_ENTITY, "invalid", "Dữ liệu gửi lên không hợp lệ.")
    }
    pub const fn package_rejected(reason: &'static str) -> Self {
        Self::new(StatusCode::UNPROCESSABLE_ENTITY, "package_rejected", reason)
    }
    /// Lỗi ngoài dự kiến: chi tiết chỉ vào log.
    pub fn internal(e: impl std::fmt::Display) -> Self {
        tracing::error!(error = %e, "lỗi nội bộ");
        Self::new(StatusCode::INTERNAL_SERVER_ERROR, "internal", "Có lỗi khi xử lý. Thử lại sau ít phút.")
    }
    pub const fn unavailable() -> Self {
        Self::new(StatusCode::SERVICE_UNAVAILABLE, "unavailable", "Hệ thống đang bận. Thử lại sau ít phút.")
    }
}

impl From<StoreError> for Problem {
    fn from(e: StoreError) -> Self {
        match e {
            StoreError::NotFound => Self::new(StatusCode::NOT_FOUND, "not_found", "Không tìm thấy nội dung này."),
            StoreError::AttemptClosed => Self::new(StatusCode::CONFLICT, "attempt_closed", "Bài đã nộp, không sửa được nữa."),
            StoreError::DeadlinePassed => Self::new(StatusCode::CONFLICT, "deadline_passed", "Đã hết giờ làm bài."),
            StoreError::NoAttemptsLeft => Self::new(StatusCode::CONFLICT, "no_attempts_left", "Bạn đã hết lượt làm bài."),
            StoreError::Database(e) => {
                tracing::error!(error = %e, "lỗi database");
                Self::new(StatusCode::INTERNAL_SERVER_ERROR, "internal", "Có lỗi khi xử lý. Thử lại sau ít phút.")
            }
        }
    }
}

impl IntoResponse for Problem {
    fn into_response(self) -> Response {
        let body = json!({ "code": self.code, "status": self.status.as_u16(), "title": self.title });
        (self.status, [(header::CONTENT_TYPE, "application/problem+json")], Json(body)).into_response()
    }
}
