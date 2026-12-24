//! Kiểm chuỗi người dùng nhập, dùng chung cho các handler.
use crate::Problem;

/// Bỏ khoảng trắng hai đầu; độ dài tính theo ký tự. Chỉ nhận xuống dòng và tab trong số ký tự điều khiển.
pub fn text<'a>(
    raw: &'a str,
    min: usize,
    max: usize,
    field: &'static str,
    message: &'static str,
) -> Result<&'a str, Problem> {
    let value = raw.trim();
    let count = value.chars().count();
    if count < min || count > max || value.chars().any(|c| c.is_control() && !"\r\n\t".contains(c)) {
        return Err(Problem::invalid().with_field(field, message));
    }
    Ok(value)
}

/// Lý do bắt buộc khi miễn, thu hồi và gia hạn.
pub fn reason(raw: &str) -> Result<&str, Problem> {
    text(raw, 10, 2000, "reason", "Lý do từ 10 đến 2000 ký tự.")
}
