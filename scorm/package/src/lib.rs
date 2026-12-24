//! Nhập gói SCORM 1.2: kiểm gói zip, tìm trang chạy và đọc nội dung tệp theo luồng. Xuất bài tự soạn ra gói.
//! Không tự ghi kho, không gọi mạng. Giới hạn và danh sách từ chối: docs/SECURITY.md, mục SCORM.

mod error;
mod export;
mod inspect;
mod manifest;
mod paths;
mod unpack;

pub use error::Rejection;
pub use export::{AssetSource, ExportError, LessonSource, export};
pub use inspect::inspect;
pub use unpack::{EntryReader, Unpacker};

/// Giới hạn khi nhập gói.
#[derive(Debug, Clone)]
pub struct Limits {
    /// Kích thước tệp zip.
    pub max_packed_bytes: u64,
    /// Số tệp (không tính thư mục).
    pub max_files: usize,
    /// Tổng số byte sau giải nén.
    pub max_unpacked_bytes: u64,
    /// Tỷ lệ nén tối đa, tính cho từng tệp và cho cả gói.
    pub max_ratio: u64,
    /// Dưới ngưỡng này không xét tỷ lệ nén, vì tệp chữ nhỏ có thể nén rất mạnh.
    pub ratio_floor_bytes: u64,
    pub max_manifest_bytes: u64,
}

impl Default for Limits {
    fn default() -> Self {
        Self {
            max_packed_bytes: 500 << 20,
            max_files: 10_000,
            max_unpacked_bytes: 2 << 30,
            max_ratio: 100,
            ratio_floor_bytes: 1 << 20,
            max_manifest_bytes: 4 << 20,
        }
    }
}

/// Một tệp đã kiểm trong gói.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FileEntry {
    /// Đường dẫn tương đối đã chuẩn hóa, phân cách bằng `/`, chưa mã hóa phần trăm.
    pub path: String,
    /// Số byte thật sau giải nén.
    pub bytes: u64,
    pub(crate) index: usize,
}

/// Kết quả kiểm một gói hợp lệ.
#[derive(Debug, Clone)]
pub struct Package {
    pub title: String,
    /// Đường dẫn trang chạy, đúng bằng `path` của một tệp. Mã hóa từng đoạn khi ghép URL.
    pub launch_href: String,
    /// Phần `?...` và `#...` đi sau đường dẫn khi mở trang chạy. Rỗng nếu không có.
    pub launch_suffix: String,
    pub unpacked_bytes: u64,
    pub files: Vec<FileEntry>,
}
