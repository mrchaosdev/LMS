//! Kiểm chuỗi người dùng nhập, dùng chung cho các handler.
use time::{Date, Month};

use crate::Problem;

/// Chuỗi tìm kiếm, bỏ khoảng trắng hai đầu; rỗng là không lọc.
pub fn term(raw: Option<&str>) -> Result<&str, Problem> {
    text(raw.unwrap_or_default(), 0, 100, "q", "Tối đa 100 ký tự.")
}

/// Bộ lọc tùy chọn chỉ nhận các giá trị trong `allowed`; rỗng là không lọc.
pub fn choice<'a>(raw: Option<&'a str>, allowed: &[&str], field: &'static str) -> Result<Option<&'a str>, Problem> {
    match raw.filter(|v| !v.is_empty()) {
        Some(value) if !allowed.contains(&value) => {
            Err(Problem::invalid().with_field(field, "Giá trị lọc không tồn tại."))
        }
        value => Ok(value),
    }
}

/// `YYYY-MM-DD`.
pub fn date(raw: &str, field: &'static str) -> Result<Date, Problem> {
    let mut parts = raw.splitn(3, '-');
    let mut parsed = || {
        let (year, month, day) = (parts.next()?, parts.next()?, parts.next()?);
        if raw.len() != 10 || year.len() != 4 || month.len() != 2 {
            return None;
        }
        let month = Month::try_from(month.parse::<u8>().ok()?).ok()?;
        Date::from_calendar_date(year.parse().ok()?, month, day.parse().ok()?).ok()
    };
    parsed().ok_or_else(|| Problem::invalid().with_field(field, "Ngày sai dạng."))
}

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

/// Đường dẫn khóa học: chữ thường không dấu, số, các cụm nối bằng một gạch ngang.
pub fn is_slug(value: &str) -> bool {
    value.len() <= 120
        && value.split('-').all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit()))
}

/// Họ tên đã bỏ khoảng trắng hai đầu.
pub fn full_name(raw: &str) -> Result<&str, Problem> {
    let name = raw.trim();
    if name.is_empty() || name.chars().count() > 200 || name.chars().any(char::is_control) {
        return Err(Problem::invalid().with_field("fullName", "Họ tên từ 1 đến 200 ký tự."));
    }
    Ok(name)
}
