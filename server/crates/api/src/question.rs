//! Ngân hàng câu hỏi và bài thi của bản nháp.
use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
};
use lms_store::{PgPool, exam_draft, question};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{Problem, auth::CurrentUser, ids::Ids, input::{choice, term, text}, paging::Page};

type Body<T> = Result<Json<T>, JsonRejection>;
type Answer = Result<Json<Value>, Problem>;
type Created = Result<(StatusCode, Json<Value>), Problem>;

const KINDS: [&str; 3] = ["single", "multiple", "written"];

#[derive(Deserialize)]
pub struct ListParams {
    q: Option<String>,
    kind: Option<String>,
    topic: Option<String>,
    difficulty: Option<i32>,
    state: Option<String>,
}

pub async fn list(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(course_id): Ids<Uuid>,
    page: Page,
    params: Result<Query<ListParams>, QueryRejection>,
) -> Answer {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    if params.difficulty.is_some_and(|d| !(1..=5).contains(&d)) {
        return Err(Problem::invalid().with_field("difficulty", "Độ khó từ 1 đến 5."));
    }
    let topic = params.topic.as_deref().map(str::trim).filter(|t| !t.is_empty());
    let topic = topic.map(|t| text(t, 1, 100, "topic", "Tối đa 100 ký tự.")).transpose()?;
    let filter = question::Filter {
        term: term(params.q.as_deref())?,
        kind: choice(params.kind.as_deref(), &KINDS, "kind")?,
        topic,
        difficulty: params.difficulty,
        retired: choice(params.state.as_deref(), &["active", "retired"], "state")? == Some("retired"),
    };
    Ok(page.respond(question::list(&pool, user, course_id, &filter, page.window()).await?))
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct OptionInput {
    pub(crate) id: String,
    pub(crate) text: String,
}

/// `QuestionInput`; `rowVersion` chỉ dùng khi sửa.
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct QuestionInput {
    #[serde(default, skip_serializing)]
    row_version: Option<i32>,
    pub(crate) kind: String,
    pub(crate) topic: String,
    pub(crate) difficulty: i32,
    pub(crate) text: String,
    pub(crate) options: Vec<OptionInput>,
    pub(crate) answer: Vec<String>,
    pub(crate) explanation: String,
}

impl QuestionInput {
    pub(crate) fn new(kind: &str, topic: String, difficulty: i32, text: String) -> Self {
        let (kind, options, answer) = (kind.to_owned(), Vec::new(), Vec::new());
        Self { row_version: None, kind, topic, difficulty, text, options, answer, explanation: String::new() }
    }
}

fn is_id(id: &str) -> bool {
    (1..=40).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

pub(crate) fn checked(input: &QuestionInput) -> Result<question::Question, Problem> {
    let invalid = |field, message| Problem::invalid().with_field(field, message);
    if !KINDS.contains(&input.kind.as_str()) {
        return Err(invalid("kind", "Loại câu không tồn tại."));
    }
    if !(1..=5).contains(&input.difficulty) {
        return Err(invalid("difficulty", "Độ khó từ 1 đến 5."));
    }
    let written = input.kind == "written";
    let count = input.options.len();
    if (written && count != 0) || (!written && !(2..=10).contains(&count)) {
        return Err(invalid("options", "Câu trắc nghiệm có 2 đến 10 lựa chọn; câu tự luận không có."));
    }
    let mut options: Vec<Value> = Vec::with_capacity(count);
    for (n, option) in input.options.iter().enumerate() {
        if !is_id(&option.id) || input.options[..n].iter().any(|o| o.id == option.id) {
            return Err(invalid("options", "Mã lựa chọn sai dạng hoặc trùng."));
        }
        let content = text(&option.text, 1, 1000, "options", "Mỗi lựa chọn từ 1 đến 1000 ký tự.")?;
        options.push(json!({ "id": option.id, "text": content }));
    }
    let known = input.answer.iter().enumerate().all(|(n, a)| {
        !input.answer[..n].contains(a) && input.options.iter().any(|o| o.id == *a)
    });
    let right = input.answer.len();
    let fits = match input.kind.as_str() {
        "single" => right == 1,
        "multiple" => right >= 1,
        _ => right == 0,
    };
    if !known || !fits {
        return Err(invalid("answer", "Đáp án không khớp loại câu và các lựa chọn."));
    }
    Ok(question::Question {
        kind: input.kind.clone(),
        topic: text(&input.topic, 1, 100, "topic", "Chủ đề từ 1 đến 100 ký tự.")?.to_owned(),
        difficulty: input.difficulty,
        text: text(&input.text, 1, 5000, "text", "Câu hỏi từ 1 đến 5000 ký tự.")?.to_owned(),
        options: Value::Array(options),
        answer: (!written).then(|| json!(input.answer)),
        explanation: text(&input.explanation, 0, 2000, "explanation", "Giải thích tối đa 2000 ký tự.")?.to_owned(),
    })
}

fn row_version(given: Option<i32>) -> Result<i32, Problem> {
    given.ok_or_else(|| Problem::invalid().with_field("rowVersion", "Thiếu số phiên bản."))
}

pub async fn create(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(course_id): Ids<Uuid>,
    body: Body<QuestionInput>,
) -> Created {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let view = question::create(&pool, user, course_id, &checked(&input)?).await?;
    Ok((StatusCode::CREATED, Json(view)))
}

pub async fn save(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(question_id): Ids<Uuid>,
    body: Body<QuestionInput>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let row = row_version(input.row_version)?;
    Ok(Json(question::save(&pool, user, question_id, row, &checked(&input)?).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RetiredInput {
    retired: bool,
}

pub async fn retire(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(question_id): Ids<Uuid>,
    body: Body<RetiredInput>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    Ok(Json(question::retire(&pool, user, question_id, input.retired).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ExamQuestion {
    id: Uuid,
    points: i32,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ExamInput {
    row_version: Option<i32>,
    title: String,
    duration_minutes: i32,
    pass_percent: i32,
    max_attempts: i32,
    questions: Vec<ExamQuestion>,
    draws: Option<Vec<DrawInput>>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DrawInput {
    topic: String,
    difficulty: Option<i32>,
    count: i32,
    points: i32,
}

fn draws(given: &[DrawInput]) -> Result<Vec<exam_draft::Draw>, Problem> {
    let invalid = |message| Problem::invalid().with_field("draws", message);
    if given.len() > 20 {
        return Err(invalid("Tối đa 20 dòng rút câu."));
    }
    given
        .iter()
        .map(|d| {
            let fits = d.difficulty.is_none_or(|v| (1..=5).contains(&v))
                && (1..=200).contains(&d.count)
                && (1..=100).contains(&d.points);
            if !fits {
                return Err(invalid("Độ khó 1 đến 5, số câu 1 đến 200, điểm 1 đến 100."));
            }
            let topic = text(&d.topic, 1, 100, "draws", "Chủ đề từ 1 đến 100 ký tự.")?.to_owned();
            Ok(exam_draft::Draw { topic, difficulty: d.difficulty, count: d.count, points: d.points })
        })
        .collect()
}

fn exam(input: &ExamInput) -> Result<exam_draft::ExamInput, Problem> {
    let invalid = |field, message| Problem::invalid().with_field(field, message);
    let within = |value: i32, max, field, message| (1..=max).contains(&value).then_some(value).ok_or_else(|| invalid(field, message));
    if input.questions.len() > 300 {
        return Err(invalid("questions", "Đề tối đa 300 câu."));
    }
    let mut questions: Vec<(Uuid, i32)> = Vec::with_capacity(input.questions.len());
    for q in &input.questions {
        if questions.iter().any(|(id, _)| *id == q.id) {
            return Err(invalid("questions", "Một câu chỉ vào đề một lần."));
        }
        questions.push((q.id, within(q.points, 100, "questions", "Điểm mỗi câu từ 1 đến 100.")?));
    }
    Ok(exam_draft::ExamInput {
        title: text(&input.title, 1, 200, "title", "Tên bài thi từ 1 đến 200 ký tự.")?.to_owned(),
        duration_minutes: within(input.duration_minutes, 480, "durationMinutes", "Thời gian từ 1 đến 480 phút.")?,
        pass_percent: within(input.pass_percent, 100, "passPercent", "Tỷ lệ đạt từ 1 đến 100.")?,
        max_attempts: within(input.max_attempts, 100, "maxAttempts", "Số lượt từ 1 đến 100.")?,
        questions,
        draws: input.draws.as_deref().map(draws).transpose()?,
    })
}

pub async fn add_exam(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(version_id): Ids<Uuid>,
    body: Body<ExamInput>,
) -> Created {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let view = exam_draft::add(&pool, user, version_id, &exam(&input)?).await?;
    Ok((StatusCode::CREATED, Json(view)))
}

pub async fn get_exam(State(pool): State<PgPool>, CurrentUser(user): CurrentUser, Ids(id): Ids<Uuid>) -> Answer {
    Ok(Json(exam_draft::get(&pool, user, id).await?))
}

pub async fn save_exam(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Body<ExamInput>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let row = row_version(input.row_version)?;
    Ok(Json(exam_draft::save(&pool, user, id, row, &exam(&input)?).await?))
}

pub async fn delete_exam(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
) -> Result<StatusCode, Problem> {
    exam_draft::delete(&pool, user, id).await?;
    Ok(StatusCode::NO_CONTENT)
}
