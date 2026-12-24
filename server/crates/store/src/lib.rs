//! Nơi duy nhất chứa SQL. Mọi hàm đọc dữ liệu học viên đều nhận người gọi và lọc trong SQL.
#[macro_use]
mod macros;

pub mod accommodation;
pub mod account;
pub mod admin;
pub mod asset;
pub mod assignment;
pub mod attempt;
pub mod audit;
mod authoring;
pub mod catalog;
pub mod certificate;
pub mod class;
pub mod class_admin;
pub mod comment;
pub mod compare;
pub mod console;
pub mod course;
pub mod decide;
pub mod enrollment;
pub mod evidence;
pub mod exam;
pub mod exam_draft;
pub mod grading;
pub mod idempotency;
pub mod invitation;
pub mod jobs;
pub mod learning;
pub mod lesson;
pub mod marking;
pub mod me;
pub mod mfa;
pub mod note;
pub mod order;
pub mod organization;
pub mod password;
pub mod path;
pub mod path_learner;
pub mod peer;
pub mod preferences;
pub mod profile;
pub mod question;
pub mod rate;
pub mod recertification;
pub mod registration;
pub mod release;
pub mod request;
pub mod request_review;
pub mod requirement;
pub mod review;
pub mod review_work;
pub mod scorm;
pub mod seat;
pub mod session;
pub mod staff;
pub mod submission;
pub mod survey;
pub mod transcript;
pub mod transfer;
pub mod version;
pub mod video;
pub mod waitlist;
pub mod workspace;

pub use sqlx::PgPool;

/// Cửa sổ của một trang. Danh sách trả `{total, items}`, cả hai đọc trong một câu lệnh.
#[derive(Clone, Copy)]
pub struct Paging {
    pub limit: i64,
    pub offset: i64,
}

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    /// Không tồn tại hoặc không có quyền xem. Cố ý không phân biệt.
    #[error("không tìm thấy")]
    NotFound,
    /// Lần nộp đã gửi, đã đạt hoặc hết lượt.
    #[error("bài nộp đã khóa")]
    SubmissionClosed,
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
    #[error("quá nhiều dòng để xuất")]
    TooManyRows,
    #[error("không đủ chỗ trống")]
    NotEnoughSeats,
    #[error("đơn đã đóng")]
    OrderClosed,
    #[error("người này đã bắt đầu học")]
    SeatInUse,
    #[error("lớp đã hủy")]
    ClassCancelled,
    /// Lỗi theo từng người trong danh sách gửi lên: (vị trí từ 0, câu lỗi).
    #[error("danh sách không hợp lệ")]
    People(Vec<(usize, &'static str)>),
    /// Thấy được nhưng không được làm việc này.
    #[error("không được phép")]
    Forbidden,
    /// Bản đã gửi duyệt hoặc đã xuất bản.
    #[error("phiên bản đã khóa")]
    VersionLocked,
    /// Câu trong bài chưa trả lời xong: (mã khối, câu lỗi).
    #[error("bài chưa làm xong")]
    Unfinished(Vec<(String, &'static str)>),
    #[error("phiên bản còn chỗ thiếu")]
    VersionIncomplete,
    #[error("câu hỏi đã dùng")]
    QuestionLocked,
    /// Đang có thứ khác trỏ tới nên không xóa được.
    #[error("đang được dùng")]
    InUse,
    /// Tên các khóa tiên quyết chưa đạt.
    #[error("chưa đạt khóa tiên quyết")]
    RequirementsMissing(Vec<String>),
    /// Một trường mà tên phụ thuộc vị trí, ví dụ `blocks.2.assetId`.
    #[error("dữ liệu không hợp lệ: {0}")]
    Field(String, &'static str),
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
            Some("LM011") => Self::SeatInUse,
            Some("LM012") => Self::Conflict,
            Some("LM013") => Self::EnrollmentExpired,
            // Tự chấm, tự xử lý: các hàm đã kiểm trước; trigger là lớp cuối.
            Some("LM021") => Self::Forbidden,
            Some("LM020" | "LM022" | "LM023") => Self::Conflict,
            Some("LM014") => Self::ClassCancelled,
            Some("LM002" | "LM015") => Self::VersionLocked,
            Some("LM016") => Self::QuestionLocked,
            Some("LM019") => Self::Invalid { field: "courseIds", message: "Hai khóa không thể là điều kiện của nhau." },
            Some("LM017") => Self::Invalid { field: "blocks", message: "Tệp thuộc khóa khác." },
            // Chỉ cho thêm mới, số chỗ cố định, chưa có quyết định đạt,
            // tự công bố thực hành, còn điều kiện chưa đạt: đều xung đột với dữ liệu hiện có.
            Some("LM001" | "LM005" | "LM006" | "LM007" | "LM008") => Self::Conflict,
            _ => Self::Database(e),
        }
    }
}
