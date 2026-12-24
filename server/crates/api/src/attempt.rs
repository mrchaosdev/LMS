use axum::{Json, extract::{State, rejection::JsonRejection}, http::StatusCode};
use lms_domain::exam::passed;
use lms_store::{PgPool, attempt, grading};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{Problem, auth::CurrentUser, ids::Ids};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartInput {
    enrollment_id: Uuid,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Attempt {
    id: Uuid,
    status: String,
    #[serde(with = "time::serde::rfc3339")]
    server_now: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339")]
    deadline_at: OffsetDateTime,
    questions: Vec<Question>,
}

#[derive(Serialize)]
pub struct Question {
    id: Uuid,
    position: i32,
    points: i32,
    kind: String,
    prompt: Value,
    options: Vec<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    saved: Option<Value>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Outcome {
    attempt_id: Uuid,
    status: String,
    #[serde(with = "time::serde::rfc3339")]
    submitted_at: OffsetDateTime,
    score: Option<i32>,
    max_score: i32,
    passed: Option<bool>,
    topics: serde_json::Value,
    can_appeal: bool,
}

pub async fn start(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(exam_id): Ids<Uuid>,
    body: Result<Json<StartInput>, JsonRejection>,
) -> Result<(StatusCode, Json<Attempt>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let started = attempt::start(&pool, user, exam_id, input.enrollment_id).await?;
    let status = if started.created { StatusCode::CREATED } else { StatusCode::OK };
    Ok((status, Json(load(&pool, user, started.attempt_id).await?)))
}

pub async fn get(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(attempt_id): Ids<Uuid>,
) -> Result<Json<Attempt>, Problem> {
    Ok(Json(load(&pool, user, attempt_id).await?))
}

pub async fn submit(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(attempt_id): Ids<Uuid>,
) -> Result<Json<Outcome>, Problem> {
    Ok(Json(grading::submit(&pool, user, attempt_id).await?.into()))
}

impl From<grading::Outcome> for Outcome {
    fn from(o: grading::Outcome) -> Self {
        Self {
            attempt_id: o.attempt_id,
            status: o.status,
            submitted_at: o.submitted_at,
            score: o.score,
            max_score: o.max_score,
            passed: o.score.map(|s| passed(s, o.max_score, o.pass_percent)),
            topics: o.topics,
            can_appeal: o.can_appeal,
        }
    }
}

async fn load(pool: &PgPool, user: Uuid, attempt_id: Uuid) -> Result<Attempt, Problem> {
    let (head, rows) = attempt::view(pool, user, attempt_id).await?;
    let questions = rows
        .into_iter()
        .map(|q| Question {
            id: q.question_id,
            position: q.position,
            points: q.points,
            kind: q.kind,
            prompt: public_prompt(&q.prompt),
            options: public_options(&q.options),
            saved: q.revision.zip(q.value).map(|(revision, value)| json!({ "revision": revision, "value": value })),
        })
        .collect();
    Ok(Attempt {
        id: head.id,
        status: head.status,
        server_now: head.server_now,
        deadline_at: head.deadline_at,
        questions,
    })
}

/// Chỉ trả phần để hiển thị. Lời giải hay ghi chú của người soạn không ra ngoài.
pub(crate) fn public_prompt(prompt: &Value) -> Value {
    let shown = ["text", "image"].into_iter().filter_map(|k| prompt.get(k).map(|v| (k.to_owned(), v.clone())));
    Value::Object(shown.collect())
}

/// Chỉ giữ `id` và `text`, để dữ liệu thừa trong ngân hàng đề không lộ đáp án.
fn public_options(options: &Value) -> Vec<Value> {
    options
        .as_array()
        .into_iter()
        .flatten()
        .map(|o| json!({ "id": o["id"], "text": o["text"] }))
        .collect()
}
