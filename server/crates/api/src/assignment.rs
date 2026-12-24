//! Đề bài trong bản nháp, và phần học viên làm và nộp bài.
use std::path::Path;

use axum::{
    Json,
    body::Body as Stream,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
};
use lms_domain::{filetype::{self, Kind}, richdoc};
use lms_store::{PgPool, assignment, submission};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{AppState, Problem, asset, auth::CurrentUser, ids::Ids, input::text, upload};

type Body<T> = Result<Json<T>, JsonRejection>;
type Answer = Result<Json<Value>, Problem>;
type Created = Result<(StatusCode, Json<Value>), Problem>;

const MB: u64 = 1024 * 1024;

fn sign_template(state: &AppState, view: &mut Value) -> Result<(), Problem> {
    view.get_mut("template").map_or(Ok(()), |t| asset::sign(&state.config, t))
}

/// Ký liên kết mọi tệp của một `Submission`.
pub(crate) fn sign_files(state: &AppState, submission: &mut Value) -> Result<(), Problem> {
    asset::sign_all(&state.config, submission.get_mut("files"))
}

fn title(raw: &str) -> Result<&str, Problem> {
    text(raw, 1, 200, "title", "Tên bài từ 1 đến 200 ký tự.")
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NewAssignment {
    title: String,
}

pub async fn add(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(version): Ids<Uuid>,
    body: Body<NewAssignment>,
) -> Created {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let view = assignment::add(&state.pool, user, version, title(&input.title)?).await?;
    Ok((StatusCode::CREATED, Json(view)))
}

pub async fn get(State(state): State<AppState>, CurrentUser(user): CurrentUser, Ids(id): Ids<Uuid>) -> Answer {
    let mut view = assignment::get(&state.pool, user, id).await?;
    sign_template(&state, &mut view)?;
    Ok(Json(view))
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct RubricItem {
    id: String,
    label: String,
    max_points: i32,
    hint: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct AssignmentInput {
    row_version: i32,
    title: String,
    instructions: Value,
    #[serde(deserialize_with = "Option::deserialize")]
    template_id: Option<Uuid>,
    rubric: Vec<RubricItem>,
    pass_percent: i32,
    max_submissions: i32,
    #[serde(deserialize_with = "Option::deserialize")]
    due_days: Option<i32>,
    peer_reviews: i32,
}

fn checked(input: AssignmentInput) -> Result<assignment::AssignmentInput, Problem> {
    let invalid = |field, message| Problem::invalid().with_field(field, message);
    if input.rubric.len() > 20 {
        return Err(invalid("rubric", "Tối đa 20 tiêu chí."));
    }
    let mut rubric: Vec<RubricItem> = Vec::with_capacity(input.rubric.len());
    for item in input.rubric {
        let id_ok = (1..=40).contains(&item.id.len())
            && item.id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-');
        if !id_ok || rubric.iter().any(|r| r.id == item.id) {
            return Err(invalid("rubric", "Mã tiêu chí sai dạng hoặc trùng."));
        }
        if !(1..=1000).contains(&item.max_points) {
            return Err(invalid("rubric", "Điểm mỗi tiêu chí từ 1 đến 1000."));
        }
        let label = text(&item.label, 1, 200, "rubric", "Tên tiêu chí từ 1 đến 200 ký tự.")?.to_owned();
        let hint = text(&item.hint, 0, 1000, "rubric", "Gợi ý tối đa 1000 ký tự.")?.to_owned();
        rubric.push(RubricItem { label, hint, ..item });
    }
    richdoc::check(&input.instructions).map_err(|message| invalid("instructions", message))?;
    if !(1..=100).contains(&input.pass_percent) {
        return Err(invalid("passPercent", "Tỷ lệ đạt từ 1 đến 100."));
    }
    if !(1..=20).contains(&input.max_submissions) {
        return Err(invalid("maxSubmissions", "Số lần nộp từ 1 đến 20."));
    }
    if input.due_days.is_some_and(|d| !(1..=1095).contains(&d)) {
        return Err(invalid("dueDays", "Hạn nộp từ 1 đến 1095 ngày."));
    }
    if !(0..=5).contains(&input.peer_reviews) {
        return Err(invalid("peerReviews", "Số người nhận xét từ 0 đến 5."));
    }
    Ok(assignment::AssignmentInput {
        title: title(&input.title)?.to_owned(),
        instructions: input.instructions,
        template_id: input.template_id,
        rubric: json!(rubric),
        pass_percent: input.pass_percent,
        max_submissions: input.max_submissions,
        due_days: input.due_days,
        peer_reviews: input.peer_reviews,
    })
}

pub async fn save(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Body<AssignmentInput>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let row = input.row_version;
    let mut view = assignment::save(&state.pool, user, id, row, &checked(input)?).await?;
    sign_template(&state, &mut view)?;
    Ok(Json(view))
}

pub async fn delete(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
) -> Result<StatusCode, Problem> {
    assignment::delete(&pool, user, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn mine(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids((enrollment, id)): Ids<(Uuid, Uuid)>,
) -> Answer {
    let mut view = submission::mine(&state.pool, user, enrollment, id).await?;
    sign_template(&state, &mut view)?;
    let sent = view.get_mut("submissions").and_then(Value::as_array_mut);
    sent.into_iter().flatten().try_for_each(|s| sign_files(&state, s))?;
    Ok(Json(view))
}

pub async fn start(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids((enrollment, id)): Ids<(Uuid, Uuid)>,
) -> Created {
    let (mut view, created) = submission::start(&state.pool, user, enrollment, id).await?;
    sign_files(&state, &mut view)?;
    Ok((if created { StatusCode::CREATED } else { StatusCode::OK }, Json(view)))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct BodyInput {
    row_version: i32,
    body: String,
}

pub async fn save_body(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Body<BodyInput>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let written = text(&input.body, 0, 50_000, "body", "Bài tối đa 50.000 ký tự.")?;
    let mut view = submission::save(&state.pool, user, id, input.row_version, written).await?;
    sign_files(&state, &mut view)?;
    Ok(Json(view))
}

pub async fn submit(State(state): State<AppState>, CurrentUser(user): CurrentUser, Ids(id): Ids<Uuid>) -> Answer {
    let mut view = submission::submit(&state.pool, user, id).await?;
    sign_files(&state, &mut view)?;
    Ok(Json(view))
}

/// Loại thật của tệp nộp và trần dung lượng; `None` khi không thuộc loại được nhận.
fn sniff(path: &Path) -> std::io::Result<Option<(Kind, u64)>> {
    if let Some(video) = asset::sniff(path, "video")? {
        return Ok(Some((video, 500 * MB)));
    }
    let found = match asset::sniff(path, "image")? {
        Some(image) => Some(image),
        None => asset::sniff(path, "document")?,
    };
    let known = [filetype::PDF, filetype::DOCX, filetype::XLSX, filetype::PPTX];
    Ok(found
        .filter(|(mime, _)| matches!(*mime, "image/png" | "image/jpeg" | "image/webp") || known.iter().any(|k| k.0 == *mime))
        .map(|kind| (kind, 50 * MB)))
}

#[derive(Deserialize)]
pub struct FileParams {
    name: String,
}

pub async fn add_file(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    params: Result<Query<FileParams>, QueryRejection>,
    body: Stream,
) -> Created {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let name = params.name.trim();
    if name.is_empty() || name.chars().count() > 200 || name.chars().any(char::is_control) {
        return Err(Problem::invalid().with_field("name", "Tên tệp từ 1 đến 200 ký tự."));
    }
    // Quyền và trạng thái kiểm trước khi đọc thân.
    submission::require_draft(&state.pool, user, id).await?;
    let too_large = || Problem::file_rejected("Tệp quá lớn.");
    let received = upload::receive(&state, body, 500 * MB, too_large()).await?;
    let path = received.path.clone();
    let found = tokio::task::spawn_blocking(move || sniff(&path))
        .await
        .map_err(Problem::internal)?
        .map_err(Problem::internal)?;
    let ((mime, extension), limit) =
        found.ok_or_else(|| Problem::file_rejected("Chỉ nhận ảnh, PDF, Word, Excel, PowerPoint, MP4 hoặc WebM."))?;
    if received.bytes > limit {
        return Err(too_large());
    }
    let new = submission::NewFile {
        file_name: name.to_owned(),
        mime,
        bytes: i64::try_from(received.bytes).map_err(Problem::internal)?,
        prefix: Uuid::new_v4().simple().to_string(),
    };
    // Tác vụ riêng: trình duyệt ngắt lúc này thì không để tệp mồ côi.
    let task = tokio::spawn(async move {
        let storage = asset::storage(&state.config);
        let target = storage
            .locate(&new.prefix, &format!("file.{extension}"))
            .ok_or_else(|| Problem::internal("tiền tố sai"))?;
        let parent = target.parent().ok_or_else(|| Problem::internal("tiền tố sai"))?;
        tokio::fs::create_dir_all(parent).await.map_err(Problem::internal)?;
        tokio::fs::rename(&received.path, &target).await.map_err(Problem::internal)?;
        match submission::add_file(&state.pool, user, id, &new).await {
            Ok(mut file) => {
                asset::sign(&state.config, &mut file)?;
                Ok(file)
            }
            Err(e) => {
                storage.remove(&new.prefix).map_err(Problem::internal)?;
                Err(Problem::from(e))
            }
        }
    });
    Ok((StatusCode::CREATED, Json(task.await.map_err(Problem::internal)??)))
}

pub async fn remove_file(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
) -> Result<StatusCode, Problem> {
    let prefix = submission::remove_file(&state.pool, user, id).await?;
    asset::discard(&state.config, vec![prefix]).await;
    Ok(StatusCode::NO_CONTENT)
}
