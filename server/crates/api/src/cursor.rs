//! Phân trang bằng cursor mờ: khóa của dòng cuối, viết dạng hex.
use std::str::FromStr;

use serde::Serialize;

use crate::{Problem, crypto::hex};

pub const PAGE: usize = 100;
/// Đọc dư một dòng để biết còn trang sau.
pub const FETCH: i64 = PAGE as i64 + 1;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Page<T> {
    pub items: Vec<T>,
    pub next_cursor: Option<String>,
}

/// Cắt về một trang từ `FETCH` dòng; `key` lấy khóa sắp xếp của một dòng.
pub fn page<T>(mut items: Vec<T>, key: impl Fn(&T) -> String) -> Page<T> {
    let more = items.len() > PAGE;
    items.truncate(PAGE);
    let next_cursor = items.last().filter(|_| more).map(|last| hex(key(last).as_bytes()));
    Page { items, next_cursor }
}

/// Đọc cursor của trình duyệt. Sai dạng trả 422.
pub fn decode<T: FromStr>(cursor: Option<&str>) -> Result<Option<T>, Problem> {
    let Some(cursor) = cursor else { return Ok(None) };
    let invalid = || Problem::invalid().with_field("cursor", "Cursor không hợp lệ.");
    if cursor.len() > 200 || cursor.len() % 2 != 0 || !cursor.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(invalid());
    }
    let bytes: Result<Vec<u8>, _> =
        (0..cursor.len()).step_by(2).map(|i| u8::from_str_radix(&cursor[i..i + 2], 16)).collect();
    let text = String::from_utf8(bytes.map_err(|_| invalid())?).map_err(|_| invalid())?;
    text.parse().map(Some).map_err(|_| invalid())
}
