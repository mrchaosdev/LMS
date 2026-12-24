//! Đọc file Excel người dùng tải lên. File hỏng hay độc trả lý do, không panic, không tốn quá giới hạn.
use std::{
    collections::{BTreeMap, HashSet},
    io::{Cursor, Read},
};

use calamine::{DataRef, Reader, Xlsx};
use lms_domain::account::clean_email;
use serde::Serialize;

pub const MAX_BYTES: usize = 5 * 1024 * 1024;
const MAX_ROWS: u32 = 5000;
const MAX_UNPACKED: u64 = 50 * 1024 * 1024;
const MAX_ENTRIES: usize = 500;
const MAX_COLUMNS: u32 = 200;
/// Chuỗi trả lại cho người xem bị cắt ở đây.
const MAX_ECHO: usize = 300;

const BROKEN: &str = "Không đọc được file. Hãy lưu lại dạng Excel (.xlsx).";
pub const TOO_BIG: &str = "File lớn hơn 5 MB.";
const UNPACKS_TOO_BIG: &str = "File giải nén quá lớn.";
const TOO_MANY_ROWS: &str = "File có quá 5.000 dòng.";
const NO_COLUMNS: &str = "Dòng đầu phải có cột \"Email\" và \"Họ tên\".";
const NO_ROWS: &str = "File không có dòng dữ liệu nào.";

/// Một dòng dữ liệu; `row` là số dòng trong Excel.
pub struct Row {
    pub row: u32,
    pub email: String,
    pub full_name: String,
}

/// Kiểm tổng kích thước khai báo rồi giải nén thật vào hư không, trước khi đưa cho bộ đọc Excel.
fn check_zip(bytes: &[u8]) -> Result<(), &'static str> {
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).map_err(|_| BROKEN)?;
    if zip.len() > MAX_ENTRIES {
        return Err(UNPACKS_TOO_BIG);
    }
    let mut declared = 0_u64;
    for index in 0..zip.len() {
        declared = declared.saturating_add(zip.by_index_raw(index).map_err(|_| BROKEN)?.size());
    }
    if declared > MAX_UNPACKED {
        return Err(UNPACKS_TOO_BIG);
    }
    let mut left = MAX_UNPACKED;
    for index in 0..zip.len() {
        let entry = zip.by_index(index).map_err(|_| BROKEN)?;
        let read = std::io::copy(&mut entry.take(left + 1), &mut std::io::sink()).map_err(|_| BROKEN)?;
        left = left.checked_sub(read).ok_or(UNPACKS_TOO_BIG)?;
    }
    Ok(())
}

fn cell_text(value: &DataRef<'_>, max: usize) -> String {
    let raw = match value {
        DataRef::String(v) => v.clone(),
        DataRef::SharedString(v) => (*v).to_owned(),
        DataRef::Int(v) => v.to_string(),
        DataRef::Float(v) => v.to_string(),
        DataRef::Bool(v) => v.to_string(),
        _ => String::new(),
    };
    // Xuống dòng trong ô được giữ, ký tự điều khiển khác thành khoảng trắng.
    let clean: String = raw.chars().map(|c| if c.is_control() && c != '\n' { ' ' } else { c }).collect();
    clean.trim().chars().take(max).collect()
}

/// Tiêu đề không phân biệt hoa thường, dấu (cả dạng tổ hợp) và khoảng trắng thừa.
fn header(value: &str) -> String {
    let folded: String = value
        .to_lowercase()
        .chars()
        .filter(|c| !('\u{300}'..='\u{36f}').contains(c))
        .map(|c| match c {
            'ọ' => 'o',
            'ê' => 'e',
            'à' => 'a',
            other => other,
        })
        .collect();
    folded.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub(crate) type Grid = BTreeMap<u32, BTreeMap<u32, String>>;

/// Đọc trang tính đầu tiên, từng ô một: ô ở cuối bảng tính không làm cấp phát cả vùng. `max_row` là chỉ số
/// dòng cuối được nhận (dòng tiêu đề là 0), `max_chars` cắt chữ của mỗi ô.
pub(crate) fn grid(bytes: &[u8], max_row: u32, max_chars: usize, too_many: &'static str) -> Result<Grid, &'static str> {
    if bytes.len() > MAX_BYTES {
        return Err(TOO_BIG);
    }
    check_zip(bytes)?;
    let mut book = Xlsx::new(Cursor::new(bytes)).map_err(|_| BROKEN)?;
    let sheet = book.sheet_names().first().cloned().ok_or(BROKEN)?;
    let mut reader = book.worksheet_cells_reader(&sheet).map_err(|_| BROKEN)?;
    let mut rows = Grid::new();
    while let Some(cell) = reader.next_cell().map_err(|_| BROKEN)? {
        let (row, column) = cell.get_position();
        let value = cell_text(cell.get_value(), max_chars);
        if value.is_empty() || column >= MAX_COLUMNS {
            continue;
        }
        if row > max_row {
            return Err(too_many);
        }
        rows.entry(row).or_default().insert(column, value);
    }
    Ok(rows)
}

pub fn parse(bytes: &[u8]) -> Result<Vec<Row>, &'static str> {
    let mut rows = grid(bytes, MAX_ROWS, MAX_ECHO, TOO_MANY_ROWS)?;
    let titles = rows.remove(&0).ok_or(NO_COLUMNS)?;
    let column = |names: &[&str]| titles.iter().find(|(_, v)| names.contains(&header(v).as_str())).map(|(c, _)| *c);
    let email = column(&["email"]).ok_or(NO_COLUMNS)?;
    let name = column(&["ho ten", "ho va ten"]).ok_or(NO_COLUMNS)?;
    let data: Vec<Row> = rows
        .into_iter()
        .map(|(index, mut cells)| Row {
            row: index + 1,
            email: cells.remove(&email).unwrap_or_default(),
            full_name: cells.remove(&name).unwrap_or_default(),
        })
        .filter(|r| !r.email.is_empty() || !r.full_name.is_empty())
        .collect();
    if data.is_empty() {
        return Err(NO_ROWS);
    }
    Ok(data)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewRow {
    row: u32,
    email: String,
    full_name: String,
    error: Option<&'static str>,
}

#[derive(Serialize)]
pub struct Preview {
    rows: Vec<PreviewRow>,
    valid: usize,
    invalid: usize,
    available: i64,
}

/// `assigned`: email đã có trong đơn, chữ thường.
pub fn preview(rows: Vec<Row>, assigned: &HashSet<String>, available: i64) -> Preview {
    let mut seen = HashSet::new();
    let rows: Vec<PreviewRow> = rows
        .into_iter()
        .map(|Row { row, email, full_name }| {
            let lower = email.to_lowercase();
            let error = if email.is_empty() {
                Some("email_missing")
            } else if email.chars().count() > 254 || full_name.chars().count() > 200 {
                Some("too_long")
            } else if clean_email(&email).is_none() {
                Some("email_invalid")
            } else if full_name.is_empty() {
                Some("name_missing")
            } else if assigned.contains(&lower) {
                Some("already_assigned")
            } else if !seen.insert(lower) {
                Some("duplicate_in_file")
            } else {
                None
            };
            PreviewRow { row, email, full_name, error }
        })
        .collect();
    let valid = rows.iter().filter(|r| r.error.is_none()).count();
    Preview { valid, invalid: rows.len() - valid, available, rows }
}

#[cfg(test)]
mod tests {
    use std::io::Write;

    use rust_xlsxwriter::Workbook;
    use zip::write::SimpleFileOptions;

    use super::*;

    fn sheet(cells: &[(u32, u16, &str)]) -> Vec<u8> {
        let mut book = Workbook::new();
        let page = book.add_worksheet();
        for (row, column, value) in cells {
            page.write_string(*row, *column, *value).expect("ghi ô");
        }
        book.save_to_buffer().expect("tạo file")
    }

    fn archive(name: &str, content: &[u8]) -> Vec<u8> {
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
        zip.start_file(name, SimpleFileOptions::default()).expect("tạo mục");
        zip.write_all(content).expect("ghi mục");
        zip.finish().expect("đóng zip").into_inner()
    }

    #[test]
    fn reads_headers_without_case_and_accents() {
        let bytes = sheet(&[(0, 0, "HỌ VÀ TÊN"), (0, 2, "email"), (1, 0, "An"), (1, 2, "an@a.vn"), (3, 2, "b@a.vn")]);
        let rows = parse(&bytes).expect("đọc được");
        assert_eq!(rows.iter().map(|r| r.row).collect::<Vec<_>>(), [2, 4]);
        let preview = preview(rows, &HashSet::new(), 5);
        assert_eq!((preview.valid, preview.invalid), (1, 1));
    }

    #[test]
    fn broken_files_give_a_reason() {
        let good = sheet(&[(0, 0, "Email"), (0, 1, "Họ tên"), (1, 0, "a@a.vn")]);
        let truncated = &good[..good.len() / 2];
        for bad in [&b""[..], b"khong phai excel", b"PK\x03\x04rac", truncated, &archive("a.txt", b"x")] {
            assert!(parse(bad).is_err());
        }
        // Đảo từng đoạn byte: kết quả nào cũng được, miễn không panic.
        for start in (0..good.len()).step_by(97) {
            let mut damaged = good.clone();
            damaged.iter_mut().skip(start).take(8).for_each(|b| *b ^= 0xff);
            let _ = parse(&damaged);
        }
    }

    #[test]
    fn rejects_bombs_and_oversized_sheets() {
        let zeros = vec![0; usize::try_from(MAX_UNPACKED).expect("vừa") + 1];
        assert_eq!(parse(&archive("xl/workbook.xml", &zeros)).err(), Some(UNPACKS_TOO_BIG));
        assert_eq!(parse(&vec![0; MAX_BYTES + 1]).err(), Some(TOO_BIG));
        let far = sheet(&[(0, 0, "Email"), (0, 1, "Họ tên"), (1_048_575, 0, "a@a.vn")]);
        assert_eq!(parse(&far).err(), Some(TOO_MANY_ROWS));
        assert_eq!(parse(&sheet(&[(0, 0, "Email")])).err(), Some(NO_COLUMNS));
    }
}
