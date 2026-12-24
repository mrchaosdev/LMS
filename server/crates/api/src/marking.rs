//! Chấm tự luận.
use std::collections::HashSet;

use axum::{Json, extract::{State, rejection::JsonRejection}};
use lms_store::{PgPool, marking};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{Problem, attempt, auth::CurrentUser, ids::Ids, paging::Page};

pub async fn queue(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    page: Page,
) -> Result<Json<Value>, Problem> {
    Ok(page.respond(marking::queue(&pool, user, class_id, page.window()).await?))
}

pub async fn essays(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(attempt_id): Ids<Uuid>,
) -> Result<Json<Vec<Value>>, Problem> {
    let essays = marking::essays(&pool, user, attempt_id).await?;
    let items = essays.into_iter().map(|e| {
        json!({ "questionId": e.question_id, "position": e.position, "prompt": attempt::public_prompt(&e.prompt),
                "maxPoints": e.max_points, "answer": e.answer })
    });
    Ok(Json(items.collect()))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Grade {
    question_id: Uuid,
    points: i32,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct GradeInput {
    grades: Vec<Grade>,
}

pub async fn grade(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(attempt_id): Ids<Uuid>,
    body: Result<Json<GradeInput>, JsonRejection>,
) -> Result<Json<attempt::Outcome>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let mut seen = HashSet::new();
    if input.grades.is_empty()
        || input.grades.len() > 200
        || !input.grades.iter().all(|g| seen.insert(g.question_id))
    {
        return Err(Problem::invalid().with_field("grades", "Từ 1 đến 200 câu, mỗi câu một lần."));
    }
    let grades: Vec<(Uuid, i32)> = input.grades.iter().map(|g| (g.question_id, g.points)).collect();
    Ok(Json(marking::grade(&pool, user, attempt_id, &grades).await?.into()))
}
