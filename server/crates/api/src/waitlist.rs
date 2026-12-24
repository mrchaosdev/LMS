//! Danh sách chờ của lớp.
use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::StatusCode,
};
use lms_domain::account::clean_email;
use lms_store::{PgPool, waitlist};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{Problem, auth::CurrentUser, class, ids::Ids, input::full_name, paging::Page};

pub async fn list(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    page: Page,
) -> Result<Json<Value>, Problem> {
    Ok(page.respond(waitlist::list(&pool, user, class_id, page.window()).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct AddInput {
    email: Option<String>,
    full_name: Option<String>,
    registration_id: Option<Uuid>,
}

pub async fn add(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    body: Result<Json<AddInput>, JsonRejection>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let source = match (input.registration_id, input.email.as_deref(), input.full_name.as_deref()) {
        (Some(id), None, None) => waitlist::Source::Registration(id),
        (None, Some(email), Some(name)) => waitlist::Source::Person {
            email: clean_email(email).ok_or_else(|| Problem::invalid().with_field("email", "Email sai dạng."))?,
            full_name: full_name(name)?,
        },
        _ => return Err(Problem::invalid().with_field("email", "Gửi email và họ tên, hoặc mã đăng ký.")),
    };
    let added = waitlist::add(&pool, user, class_id, source).await?;
    let status = if added.created { StatusCode::CREATED } else { StatusCode::OK };
    Ok((status, Json(added.entry)))
}

pub async fn remove(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
) -> Result<StatusCode, Problem> {
    waitlist::remove(&pool, user, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EnrollInput {
    count: i64,
}

pub async fn enroll(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    body: Result<Json<EnrollInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if !(1..=200).contains(&input.count) {
        return Err(Problem::invalid().with_field("count", "Từ 1 đến 200 người."));
    }
    let result = waitlist::enroll(&pool, user, class_id, input.count).await?;
    Ok(Json(class::enroll_result(result)))
}
