use std::borrow::Cow;

use axum::{Json, http::{StatusCode, header}, response::{IntoResponse, Response}};
use lms_store::StoreError;
use serde_json::{Value, json};

/// Lỗi trả cho trình duyệt. Chi tiết nội bộ chỉ ghi vào log.
#[derive(Debug)]
pub struct Problem {
    status: StatusCode,
    code: &'static str,
    title: Cow<'static, str>,
    fields: Vec<(Cow<'static, str>, &'static str)>,
}

impl Problem {
    const fn new(status: StatusCode, code: &'static str, title: &'static str) -> Self {
        Self { status, code, title: Cow::Borrowed(title), fields: Vec::new() }
    }
    /// Gắn câu lỗi cho một trường của thân gửi lên.
    pub fn with_field(mut self, field: &'static str, message: &'static str) -> Self {
        self.fields.push((field.into(), message));
        self
    }
    /// Như `with_field` khi tên trường phụ thuộc vị trí.
    pub fn with_key(mut self, key: String, message: &'static str) -> Self {
        self.fields.push((key.into(), message));
        self
    }
    /// Câu lỗi đầu tiên, cho bản xem trước theo dòng.
    pub(crate) fn first_message(&self) -> &str {
        self.fields.first().map_or(&self.title, |(_, message)| message)
    }

    pub const fn unauthenticated() -> Self {
        Self::new(StatusCode::UNAUTHORIZED, "unauthenticated", "Phiên đã hết hạn. Đăng nhập lại để tiếp tục.")
    }
    pub const fn bad_credentials() -> Self {
        Self::new(StatusCode::UNAUTHORIZED, "bad_credentials", "Email hoặc mật khẩu không đúng.")
    }
    pub const fn mfa_required() -> Self {
        Self::new(StatusCode::UNAUTHORIZED, "mfa_required", "Cần xác thực hai lớp để tiếp tục.")
    }
    pub const fn rate_limited() -> Self {
        Self::new(StatusCode::TOO_MANY_REQUESTS, "rate_limited", "Bạn thử quá nhiều lần. Đợi 15 phút rồi thử lại.")
    }
    pub const fn rate_limited_briefly() -> Self {
        Self::new(StatusCode::TOO_MANY_REQUESTS, "rate_limited", "Bạn tra cứu quá nhiều lần. Đợi một phút rồi thử lại.")
    }
    pub const fn rate_limited_for_an_hour() -> Self {
        Self::new(StatusCode::TOO_MANY_REQUESTS, "rate_limited", "Bạn gửi lại quá nhiều lần. Đợi một giờ rồi thử lại.")
    }
    pub const fn file_rejected(reason: &'static str) -> Self {
        Self::new(StatusCode::UNPROCESSABLE_ENTITY, "file_rejected", reason)
    }
    pub const fn too_many_rows() -> Self {
        let title = "Quá 50.000 dòng. Thu hẹp bằng ô tìm kiếm hoặc bộ lọc rồi xuất lại.";
        Self::new(StatusCode::UNPROCESSABLE_ENTITY, "invalid", title)
    }
    pub const fn forbidden() -> Self {
        Self::new(StatusCode::FORBIDDEN, "forbidden", "Bạn không được thực hiện thao tác này.")
    }
    pub const fn conflict() -> Self {
        Self::new(StatusCode::CONFLICT, "conflict", "Thao tác xung đột với dữ liệu hiện có.")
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
            StoreError::Conflict => Self::conflict(),
            StoreError::Invalid { field, message } => Self::invalid().with_field(field, message),
            StoreError::Field(key, message) => Self::invalid().with_key(key, message),
            StoreError::Forbidden => Self::forbidden(),
            StoreError::SubmissionClosed => Self::new(
                StatusCode::CONFLICT,
                "submission_closed",
                "Bài đang chờ chấm, đã đạt, đã nộp hoặc hết lượt.",
            ),
            StoreError::Unfinished(blocks) => {
                let mut problem = Self::invalid();
                problem.fields = blocks.into_iter().map(|(id, message)| (format!("blocks.{id}").into(), message)).collect();
                problem
            }
            StoreError::VersionLocked => {
                Self::new(StatusCode::CONFLICT, "version_locked", "Phiên bản đã gửi duyệt hoặc đã xuất bản, không sửa được.")
            }
            StoreError::VersionIncomplete => {
                Self::new(StatusCode::UNPROCESSABLE_ENTITY, "version_incomplete", "Phiên bản còn chỗ thiếu.")
            }
            StoreError::QuestionLocked => {
                Self::new(StatusCode::CONFLICT, "question_locked", "Câu hỏi đã dùng, không sửa được.")
            }
            StoreError::AttemptClosed => Self::new(StatusCode::CONFLICT, "attempt_closed", "Bài đã nộp, không sửa được nữa."),
            StoreError::DeadlinePassed => Self::new(StatusCode::CONFLICT, "deadline_passed", "Đã hết giờ làm bài."),
            StoreError::NoAttemptsLeft => Self::new(StatusCode::CONFLICT, "no_attempts_left", "Bạn đã hết lượt làm bài."),
            StoreError::ClassFull => Self::new(StatusCode::CONFLICT, "class_full", "Lớp không còn đủ chỗ."),
            StoreError::AlreadyReleased => {
                Self::new(StatusCode::CONFLICT, "already_released", "Kết quả đã công bố, không sửa được nữa.")
            }
            StoreError::EnrollmentExpired => {
                Self::new(StatusCode::CONFLICT, "enrollment_expired", "Đã hết hạn học. Liên hệ điều phối viên để gia hạn.")
            }
            StoreError::TooManyRows => Self::too_many_rows(),
            StoreError::NotEnoughSeats => {
                Self::new(StatusCode::CONFLICT, "not_enough_seats", "Đơn không còn đủ chỗ trống.")
            }
            StoreError::OrderClosed => {
                Self::new(StatusCode::CONFLICT, "order_closed", "Đơn chưa xác nhận, đã đóng hoặc quá hạn.")
            }
            StoreError::SeatInUse => Self::new(StatusCode::CONFLICT, "seat_in_use", "Người này đã bắt đầu học."),
            StoreError::ClassCancelled => Self::new(StatusCode::CONFLICT, "class_cancelled", "Lớp đã hủy."),
            StoreError::InUse => Self::new(StatusCode::CONFLICT, "in_use", "Đang được điều kiện khác dùng nên không xóa được."),
            StoreError::RequirementsMissing(titles) => {
                let mut problem = Self::new(StatusCode::CONFLICT, "requirements_missing", "");
                problem.title = format!("Chưa đạt khóa tiên quyết: {}.", titles.join(", ")).into();
                problem
            }
            StoreError::People(bad) => {
                let mut problem = Self::invalid();
                problem.fields = bad.into_iter().map(|(i, message)| (format!("people.{i}").into(), message)).collect();
                problem
            }
            StoreError::Database(e) => {
                tracing::error!(error = %e, "lỗi database");
                Self::new(StatusCode::INTERNAL_SERVER_ERROR, "internal", "Có lỗi khi xử lý. Thử lại sau ít phút.")
            }
        }
    }
}

impl IntoResponse for Problem {
    fn into_response(self) -> Response {
        let mut body = json!({ "code": self.code, "status": self.status.as_u16(), "title": self.title.as_ref() });
        if !self.fields.is_empty() {
            body["fields"] = self.fields.iter().map(|(k, v)| (k.to_string(), Value::from(*v))).collect::<serde_json::Map<_, _>>().into();
        }
        (self.status, [(header::CONTENT_TYPE, "application/problem+json")], Json(body)).into_response()
    }
}
