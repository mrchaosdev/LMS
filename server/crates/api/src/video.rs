//! Tiến độ video và ghi chú cá nhân.
use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
};
use lms_store::{PgPool, note, video};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{Problem, auth::CurrentUser, ids::Ids, input::{term, text}, paging::Page};

type Body<T> = Result<Json<T>, JsonRejection>;
type Answer = Result<Json<Value>, Problem>;
type Lesson = Ids<(Uuid, Uuid)>;

const MAX_SECOND: i32 = 360_000;

fn is_block(id: &str) -> bool {
    (1..=40).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ProgressInput {
    position: i32,
    ranges: Vec<(i32, i32)>,
}

pub async fn save_progress(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((enrollment, lesson, block)): Ids<(Uuid, Uuid, String)>,
    body: Body<ProgressInput>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let within = |s: i32| (0..=MAX_SECOND).contains(&s);
    if !within(input.position) {
        return Err(Problem::invalid().with_field("position", "Vị trí ngoài khoảng cho phép."));
    }
    if input.ranges.len() > 50 || !input.ranges.iter().all(|&(from, to)| within(from) && within(to) && from <= to) {
        return Err(Problem::invalid().with_field("ranges", "Tối đa 50 đoạn [từ, đến), tính bằng giây."));
    }
    let block = if is_block(&block) { block } else { String::new() };
    Ok(Json(video::save(&pool, user, enrollment, lesson, &block, input.position, &input.ranges).await?))
}

fn note_body(raw: &str) -> Result<&str, Problem> {
    text(raw, 0, 5000, "body", "Ghi chú tối đa 5000 ký tự.")
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct NoteInput {
    body: String,
    block_id: Option<String>,
    at_seconds: Option<i32>,
}

pub async fn lesson_notes(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((enrollment, lesson)): Lesson,
    page: Page,
) -> Answer {
    Ok(page.respond(note::list_lesson(&pool, user, enrollment, lesson, page.window()).await?))
}

pub async fn add_note(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((enrollment, lesson)): Lesson,
    body: Body<NoteInput>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let written = note_body(&input.body)?;
    if input.block_id.as_deref().is_some_and(|b| !is_block(b)) {
        return Err(Problem::invalid().with_field("blockId", "Mã khối sai dạng."));
    }
    if input.at_seconds.is_some_and(|s| !(0..=MAX_SECOND).contains(&s) || input.block_id.is_none()) {
        return Err(Problem::invalid().with_field("atSeconds", "Mốc giây cần đi cùng khối video."));
    }
    if written.is_empty() && input.block_id.is_none() {
        return Err(Problem::invalid().with_field("body", "Ghi chú không gắn chỗ nào thì cần có chữ."));
    }
    let note = note::add(&pool, user, enrollment, lesson, written, input.block_id.as_deref(), input.at_seconds).await?;
    Ok((StatusCode::CREATED, Json(note)))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct NoteEdit {
    body: String,
}

pub async fn save_note(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Body<NoteEdit>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    Ok(Json(note::save(&pool, user, id, note_body(&input.body)?).await?))
}

pub async fn delete_note(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
) -> Result<StatusCode, Problem> {
    note::delete(&pool, user, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteFilter {
    q: Option<String>,
    course_id: Option<Uuid>,
}

pub async fn my_notes(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Result<Query<NoteFilter>, QueryRejection>,
) -> Answer {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let q = term(params.q.as_deref())?;
    Ok(page.respond(note::list_mine(&pool, user, q, params.course_id, page.window()).await?))
}
