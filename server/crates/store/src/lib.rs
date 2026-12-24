//! Nơi duy nhất chứa SQL. Mọi hàm đọc dữ liệu học viên đều nhận người gọi và lọc trong SQL.
/// Mốc thời gian trong JSON, luôn là UTC.
macro_rules! utc {
    ($column:literal) => {
        concat!("to_char(", $column, " at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"')")
    };
}

/// Người gọi (`$1`) được phân vào lớp `$class` và vẫn còn đúng vai trò đó. `$extra` lọc thêm theo vai.
macro_rules! is_staff {
    ($class:literal, $extra:literal) => {
        concat!(
            "exists (select 1 from class_staff s join memberships m",
            " on m.user_id = s.user_id and m.role = s.role and m.organization_id is null",
            " where s.user_id = $1 and s.class_id = ", $class, " ", $extra, ")"
        )
    };
}

/// Trạng thái đang có hiệu lực của điều kiện `c` cho ghi danh `e`.
macro_rules! latest_status {
    () => {
        "coalesce((select v.status::text from evidence v where v.enrollment_id = e.id and v.criterion_id = c.id
                   order by v.id desc limit 1), 'missing')"
    };
}

/// Ghi danh `e` của lớp `cl` còn điều kiện bắt buộc chưa đạt.
macro_rules! has_open_requirement {
    () => {
        concat!(
            "exists (select 1 from criteria c where c.version_id = cl.version_id and c.required and ",
            latest_status!(), " not in ('met', 'exempt'))"
        )
    };
}

/// Mã chứng chỉ của ghi danh `e`: bản còn hiệu lực, không thì bản mới nhất.
macro_rules! certificate_code {
    () => {
        "(select t.public_code from certificates t where t.enrollment_id = e.id
          order by (t.status = 'valid') desc, t.issued_at desc limit 1)"
    };
}

pub mod account;
pub mod admin;
pub mod attempt;
pub mod audit;
pub mod certificate;
pub mod class;
pub mod enrollment;
pub mod evidence;
pub mod exam;
pub mod grading;
pub mod jobs;
pub mod marking;
pub mod me;
pub mod mfa;
pub mod password;
pub mod rate;
pub mod release;
pub mod scorm;
pub mod session;
pub mod staff;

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
    #[error("lớp đã đủ chỗ")]
    ClassFull,
    #[error("kết quả đã công bố")]
    AlreadyReleased,
    #[error("đã hết hạn học")]
    EnrollmentExpired,
    #[error(transparent)]
    Database(sqlx::Error),
}

impl From<sqlx::Error> for StoreError {
    fn from(e: sqlx::Error) -> Self {
        // Mã LMxxx do trigger trong contracts/schema.sql đặt.
        match e.as_database_error().and_then(|d| d.code()).as_deref() {
            Some("LM003") => Self::AttemptClosed,
            Some("LM004") => Self::DeadlinePassed,
            Some("LM009") => Self::Invalid { field: "criterionId", message: "Điều kiện không thuộc khóa học này." },
            Some("LM010") => Self::AlreadyReleased,
            Some("LM013") => Self::EnrollmentExpired,
            // Chỉ cho thêm mới, nội dung đã xuất bản, số chỗ cố định, chưa có quyết định đạt,
            // tự công bố thực hành, còn điều kiện chưa đạt: đều xung đột với dữ liệu hiện có.
            Some("LM001" | "LM002" | "LM005" | "LM006" | "LM007" | "LM008") => Self::Conflict,
            _ => Self::Database(e),
        }
    }
}
