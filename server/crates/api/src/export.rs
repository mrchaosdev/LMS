//! Ghi bảng ra Excel và trả về như tệp tải xuống.
use axum::{http::header, response::{IntoResponse, Response}};
use lms_store::audit::Rows;
use rust_xlsxwriter::{Workbook, XlsxError};

use crate::Problem;

/// Giới hạn một ô của Excel.
const CELL: usize = 32_767;

/// Mọi ô ghi dạng chuỗi, nên ô bắt đầu bằng `=`, `+`, `-`, `@` không thành công thức.
fn workbook(titles: &[String], rows: &Rows) -> Result<Vec<u8>, XlsxError> {
    let mut book = Workbook::new();
    let sheet = book.add_worksheet();
    for (column, title) in (0_u16..).zip(titles) {
        sheet.write_string(0, column, title)?;
    }
    for (line, row) in (1_u32..).zip(rows) {
        for (column, value) in (0_u16..).zip(row) {
            let Some(value) = value else { continue };
            match value.char_indices().nth(CELL) {
                Some((end, _)) => sheet.write_string(line, column, &value[..end])?,
                None => sheet.write_string(line, column, value)?,
            };
        }
    }
    book.save_to_buffer()
}

/// `name` chỉ giữ chữ, số và gạch ngang.
pub fn attachment(name: &str, file: Vec<u8>) -> Response {
    let safe: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').collect();
    let headers = [
        (header::CONTENT_TYPE, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet".to_owned()),
        (header::CONTENT_DISPOSITION, format!("attachment; filename=\"{safe}.xlsx\"")),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff".to_owned()),
    ];
    (headers, file).into_response()
}

pub async fn table(name: &str, titles: Vec<String>, rows: Rows) -> Result<Response, Problem> {
    let file = tokio::task::spawn_blocking(move || workbook(&titles, &rows))
        .await
        .map_err(Problem::internal)?
        .map_err(Problem::internal)?;
    Ok(attachment(name, file))
}

pub fn titles(fixed: &[&str]) -> Vec<String> {
    fixed.iter().map(|t| (*t).to_owned()).collect()
}
