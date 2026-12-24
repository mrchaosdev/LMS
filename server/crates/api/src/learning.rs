//! Học bài tự soạn: mở, ghi chỗ đang đọc, trả lời, hoàn thành.
use axum::{Json, extract::{State, rejection::JsonRejection}, http::StatusCode};
use lms_store::{PgPool, learning};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{AppState, Problem, asset, auth::CurrentUser, ids::Ids};

type Body<T> = Result<Json<T>, JsonRejection>;
type Lesson = Ids<(Uuid, Uuid)>;

pub async fn open(State(state): State<AppState>, CurrentUser(user): CurrentUser, Ids((enrollment, lesson)): Lesson) -> Result<Json<Value>, Problem> {
    let mut view = learning::open(&state.pool, user, enrollment, lesson).await?;
    asset::sign_all(&state.config, view.get_mut("assets"))?;
    Ok(Json(view))
}

fn block_id(raw: &str) -> Result<&str, Problem> {
    if raw.is_empty() || raw.len() > 40 || raw.contains(char::is_control) {
        return Err(Problem::invalid().with_field("blockId", "Mã khối sai dạng."));
    }
    Ok(raw)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct PositionInput {
    block_id: String,
}

pub async fn position(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((enrollment, lesson)): Lesson,
    body: Body<PositionInput>,
) -> Result<StatusCode, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    learning::save_position(&pool, user, enrollment, lesson, block_id(&input.block_id)?).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct AnswerInput {
    block_id: String,
    choice: Vec<String>,
}

pub async fn answer(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((enrollment, lesson)): Lesson,
    body: Body<AnswerInput>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if !(1..=10).contains(&input.choice.len()) || input.choice.iter().any(|c| c.len() > 40) {
        return Err(Problem::invalid().with_field("choice", "Chọn từ 1 đến 10 lựa chọn."));
    }
    let result = learning::answer(&pool, user, enrollment, lesson, block_id(&input.block_id)?, &input.choice).await?;
    Ok(Json(result))
}

pub async fn complete(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((enrollment, lesson)): Lesson,
) -> Result<Json<Value>, Problem> {
    Ok(Json(json!({ "completedAt": learning::complete(&pool, user, enrollment, lesson).await? })))
}
