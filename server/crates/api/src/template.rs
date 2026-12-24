//! Tệp Excel mẫu để điền: một dòng ví dụ và ghi chú ở từng tiêu đề.
use axum::response::Response;
use rust_xlsxwriter::{Note, Workbook, XlsxError};

use crate::{Problem, auth::CurrentUser, export, ids::Ids};

/// (tiêu đề, ví dụ, ghi chú).
type Column = (&'static str, &'static str, &'static str);

const LEARNERS: &[Column] = &[
    ("Email", "nguyen.van.a@example.com", "Bắt buộc, mỗi người một email. Xóa dòng ví dụ trước khi tải lên."),
    ("Họ tên", "Nguyễn Văn A", "Bắt buộc, tối đa 200 ký tự. Tên này in trên chứng chỉ."),
];

const QUESTIONS: &[Column] = &[
    ("Loại", "Một đáp án", "Một đáp án, Nhiều đáp án, hoặc Tự luận. Xóa dòng ví dụ trước khi tải lên."),
    ("Chủ đề", "An toàn", "Bắt buộc. Dùng để rút câu ngẫu nhiên."),
    ("Độ khó", "2", "Số từ 1 đến 5."),
    ("Câu hỏi", "Bình chữa cháy CO2 dùng cho đám cháy nào?", "Bắt buộc."),
    ("Lựa chọn A", "Thiết bị điện", "Câu tự luận để trống mọi lựa chọn."),
    ("Lựa chọn B", "Kim loại kiềm", "Câu trắc nghiệm cần ít nhất hai lựa chọn."),
    ("Lựa chọn C", "", "Không bắt buộc."),
    ("Lựa chọn D", "", "Không bắt buộc."),
    ("Lựa chọn E", "", "Không bắt buộc."),
    ("Lựa chọn F", "", "Không bắt buộc."),
    ("Đáp án đúng", "A", "Chữ cái của lựa chọn đúng; nhiều đáp án cách nhau bằng dấu phẩy, ví dụ A,C."),
    ("Giải thích", "CO2 không dẫn điện.", "Không bắt buộc."),
];

fn workbook(columns: &[Column]) -> Result<Vec<u8>, XlsxError> {
    let mut book = Workbook::new();
    let sheet = book.add_worksheet();
    for (index, (title, example, note)) in (0_u16..).zip(columns) {
        sheet.write_string(0, index, *title)?;
        sheet.insert_note(0, index, &Note::new(*note))?;
        if !example.is_empty() {
            sheet.write_string(1, index, *example)?;
        }
        sheet.set_column_width(index, 24)?;
    }
    book.save_to_buffer()
}

/// `template` là tên tệp trên đường dẫn, gồm cả đuôi.
pub async fn get(CurrentUser(_): CurrentUser, Ids(template): Ids<String>) -> Result<Response, Problem> {
    let (name, columns) = match template.as_str() {
        "learners.xlsx" => ("mau-hoc-vien", LEARNERS),
        "questions.xlsx" => ("mau-cau-hoi", QUESTIONS),
        _ => return Err(lms_store::StoreError::NotFound.into()),
    };
    let file = workbook(columns).map_err(Problem::internal)?;
    Ok(export::attachment(name, file))
}
