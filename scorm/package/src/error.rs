/// Lý do từ chối gói.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum Rejection {
    #[error("not a readable zip archive")]
    NotZip,
    #[error("archive is corrupt or inconsistent")]
    Corrupt,
    #[error("archive file is too large")]
    PackedTooLarge,
    #[error("too many files")]
    TooManyFiles,
    #[error("unpacked size limit exceeded")]
    UnpackedTooLarge,
    #[error("compression ratio limit exceeded")]
    RatioTooHigh,
    #[error("absolute path")]
    AbsolutePath,
    #[error("parent directory traversal")]
    PathTraversal,
    #[error("unsafe file name")]
    UnsafeName,
    #[error("symbolic link")]
    Symlink,
    #[error("duplicate file name")]
    DuplicateName,
    #[error("encrypted entry")]
    Encrypted,
    #[error("unsupported compression method")]
    UnsupportedCompression,
    #[error("imsmanifest.xml missing at root")]
    MissingManifest,
    #[error("manifest too large")]
    ManifestTooLarge,
    #[error("manifest is not valid XML")]
    BadManifest,
    #[error("manifest contains a DTD")]
    DtdNotAllowed,
    #[error("not a SCORM 1.2 package")]
    NotScorm12,
    #[error("more than one SCO")]
    MultipleSco,
    #[error("no usable launch page")]
    NoLaunchPage,
}

impl Rejection {
    /// Thông báo tiếng Việt an toàn để trả cho người dùng: không chứa dữ liệu lấy từ gói.
    pub fn message(&self) -> &'static str {
        match self {
            Self::NotZip => "Tệp không phải gói zip đọc được.",
            Self::Corrupt => "Gói zip bị hỏng hoặc khai báo sai nội dung.",
            Self::PackedTooLarge => "Gói vượt quá kích thước cho phép (500 MB).",
            Self::TooManyFiles => "Gói có quá nhiều tệp (tối đa 10.000).",
            Self::UnpackedTooLarge => "Gói giải nén vượt quá 2 GB.",
            Self::RatioTooHigh => "Gói có tỷ lệ nén bất thường nên bị từ chối.",
            Self::AbsolutePath => "Gói chứa đường dẫn tuyệt đối.",
            Self::PathTraversal => "Gói chứa đường dẫn đi ra ngoài thư mục.",
            Self::UnsafeName => "Gói chứa tên tệp không an toàn.",
            Self::Symlink => "Gói chứa liên kết tượng trưng.",
            Self::DuplicateName => "Gói chứa tên tệp trùng nhau.",
            Self::Encrypted => "Gói chứa tệp được mã hóa.",
            Self::UnsupportedCompression => "Gói dùng kiểu nén không được hỗ trợ.",
            Self::MissingManifest => "Gói thiếu tệp imsmanifest.xml ở thư mục gốc.",
            Self::ManifestTooLarge => "Tệp imsmanifest.xml quá lớn.",
            Self::BadManifest => "Tệp imsmanifest.xml không đọc được.",
            Self::DtdNotAllowed => "Tệp imsmanifest.xml chứa DTD nên bị từ chối.",
            Self::NotScorm12 => "Chỉ nhận gói SCORM 1.2.",
            Self::MultipleSco => "Gói có nhiều SCO. Bản hiện tại chỉ nhận gói một SCO.",
            Self::NoLaunchPage => "Gói không có trang chạy hợp lệ.",
        }
    }
}
