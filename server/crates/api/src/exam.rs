use axum::{Json, extract::{State, rejection::JsonRejection}};
use lms_store::{PgPool, exam};
use serde::{Deserialize, Serialize};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{Problem, auth::CurrentUser, ids::Ids};

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AnswerInput {
    revision: i32,
    value: Vec<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedAnswer {
    accepted: bool,
    revision: i32,
    #[serde(with = "time::serde::rfc3339")]
    saved_at: OffsetDateTime,
}

pub async fn save_answer(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((attempt_id, question_id)): Ids<(Uuid, Uuid)>,
    body: Result<Json<AnswerInput>, JsonRejection>,
) -> Result<Json<SavedAnswer>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    // PostgreSQL không lưu được ký tự NUL trong jsonb.
    let bad_text = input.value.iter().any(|v| v.chars().count() > 10_000 || v.contains('\0'));
    if input.revision < 1 || input.value.len() > 20 || bad_text {
        return Err(Problem::invalid());
    }
    let row = exam::save_answer(&pool, user, attempt_id, question_id, input.revision, &input.value).await?;
    Ok(Json(SavedAnswer { accepted: row.accepted, revision: row.revision, saved_at: row.saved_at }))
}
