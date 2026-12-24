//! Nhập câu hỏi từ Excel theo mẫu `questions.xlsx`: xem trước theo dòng, rồi nhập cả loạt.
use std::collections::BTreeMap;

use axum::{
    Json,
    body::Bytes,
    extract::{State, rejection::{BytesRejection, JsonRejection}},
    http::{HeaderMap, StatusCode},
};
use lms_store::{PgPool, question};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::{
    Problem,
    auth::CurrentUser,
    ids::{self, Ids},
    import,
    question::{OptionInput, QuestionInput, checked},
};

const MAX_QUESTIONS: u32 = 500;
/// Ô dài nhất là câu hỏi 5000 ký tự; đọc dư để phép kiểm độ dài còn thấy là quá dài.
const MAX_CELL: usize = 5001;
const TOO_MANY: &str = "File có quá 500 dòng.";
const NO_COLUMNS: &str = "Dòng đầu phải đúng các cột của mẫu câu hỏi.";
const NO_ROWS: &str = "File không có dòng dữ liệu nào.";
const LETTERS: [char; 6] = ['a', 'b', 'c', 'd', 'e', 'f'];

#[derive(Serialize)]
pub struct PreviewRow {
    row: u32,
    question: Option<QuestionInput>,
    error: Option<String>,
}

#[derive(Serialize)]
pub struct Preview {
    rows: Vec<PreviewRow>,
    valid: usize,
    invalid: usize,
}

fn header(value: &str) -> String {
    value.to_lowercase().split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Một dòng thành câu hỏi; `cell` lấy ô theo tên cột.
fn read_row(cell: &dyn Fn(&str) -> String) -> Result<QuestionInput, String> {
    let kind = match header(&cell("loại")).as_str() {
        "một đáp án" => "single",
        "nhiều đáp án" => "multiple",
        "tự luận" => "written",
        _ => return Err("Cột Loại phải là Một đáp án, Nhiều đáp án hoặc Tự luận.".into()),
    };
    let difficulty = cell("độ khó").parse().map_err(|_| "Độ khó là số từ 1 đến 5.".to_owned())?;
    let mut input = QuestionInput::new(kind, cell("chủ đề"), difficulty, cell("câu hỏi"));
    input.explanation = cell("giải thích");
    for letter in LETTERS {
        let text = cell(&format!("lựa chọn {letter}"));
        if !text.is_empty() {
            input.options.push(OptionInput { id: letter.to_string(), text });
        }
    }
    input.answer = cell("đáp án đúng")
        .split([',', ';'])
        .map(|a| a.trim().to_lowercase())
        .filter(|a| !a.is_empty())
        .collect();
    checked(&input).map_err(|problem| problem.first_message().to_owned())?;
    Ok(input)
}

fn parse(bytes: &[u8]) -> Result<Preview, &'static str> {
    let mut grid = import::grid(bytes, MAX_QUESTIONS, MAX_CELL, TOO_MANY)?;
    let titles: BTreeMap<String, u32> = grid.remove(&0).ok_or(NO_COLUMNS)?.into_iter().map(|(c, v)| (header(&v), c)).collect();
    let needed = ["loại", "chủ đề", "độ khó", "câu hỏi", "đáp án đúng", "lựa chọn a", "lựa chọn b"];
    if !needed.iter().all(|n| titles.contains_key(*n)) {
        return Err(NO_COLUMNS);
    }
    let rows: Vec<PreviewRow> = grid
        .into_iter()
        .map(|(index, cells)| {
            let cell = |name: &str| titles.get(name).and_then(|c| cells.get(c)).cloned().unwrap_or_default();
            let (question, error) = match read_row(&cell) {
                Ok(question) => (Some(question), None),
                Err(error) => (None, Some(error)),
            };
            PreviewRow { row: index + 1, question, error }
        })
        .collect();
    if rows.is_empty() {
        return Err(NO_ROWS);
    }
    let valid = rows.iter().filter(|r| r.error.is_none()).count();
    Ok(Preview { valid, invalid: rows.len() - valid, rows })
}

pub async fn preview(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(course): Ids<Uuid>,
    body: Result<Bytes, BytesRejection>,
) -> Result<Json<Preview>, Problem> {
    question::require_manage(&pool, user, course).await?;
    let bytes = body.map_err(|_| Problem::file_rejected(import::TOO_BIG))?;
    let found = tokio::task::spawn_blocking(move || parse(&bytes))
        .await
        .map_err(|_| Problem::file_rejected("Không đọc được file."))?
        .map_err(Problem::file_rejected)?;
    Ok(Json(found))
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct ImportInput {
    questions: Vec<QuestionInput>,
}

pub async fn import_all(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(course): Ids<Uuid>,
    headers: HeaderMap,
    body: Result<Json<ImportInput>, JsonRejection>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let key = ids::idempotency_key(&headers)?;
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if !(1..=MAX_QUESTIONS as usize).contains(&input.questions.len()) {
        return Err(Problem::invalid().with_field("questions", "Từ 1 đến 500 câu."));
    }
    let new = input
        .questions
        .iter()
        .enumerate()
        .map(|(index, q)| {
            checked(q).map_err(|problem| {
                let message = "Câu này chưa hợp lệ.";
                tracing::debug!(reason = problem.first_message(), "câu nhập không hợp lệ");
                Problem::invalid().with_key(format!("questions.{index}"), message)
            })
        })
        .collect::<Result<Vec<_>, _>>()?;
    let request = ids::idempotent(key, &("importQuestions", course, &input))?;
    Ok((StatusCode::CREATED, Json(question::add_many(&pool, user, course, &new, request).await?)))
}
