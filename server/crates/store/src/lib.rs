//! Nơi duy nhất chứa SQL. Mọi hàm đọc dữ liệu học viên đều nhận người gọi và lọc trong SQL.
pub mod account;
pub mod admin;
pub mod attempt;
pub mod audit;
pub mod exam;
pub mod grading;
pub mod jobs;
pub mod mfa;
pub mod password;
pub mod rate;
pub mod scorm;
pub mod session;

pub use sqlx::PgPool;

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    /// Không tồn tại hoặc không có quyền xem. Cố ý không phân biệt.
    #[error("không tìm thấy")]
    NotFound,
    #[error("xung đột")]
    Conflict,
    /// Một trường trỏ tới thứ không hợp lệ.
    #[error("dữ liệu không hợp lệ: {field}")]
    Invalid { field: &'static str, message: &'static str },
    #[error("bài đã nộp")]
    AttemptClosed,
    #[error("hết lượt thi")]
    NoAttemptsLeft,
    #[error("đã hết giờ")]
    DeadlinePassed,
    #[error(transparent)]
    Database(sqlx::Error),
}

impl From<sqlx::Error> for StoreError {
    fn from(e: sqlx::Error) -> Self {
        // Mã LMxxx do trigger trong contracts/schema.sql đặt.
        match e.as_database_error().and_then(|d| d.code()).as_deref() {
            Some("LM003") => Self::AttemptClosed,
            Some("LM004") => Self::DeadlinePassed,
            _ => Self::Database(e),
        }
    }
}
