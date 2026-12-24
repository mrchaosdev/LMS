//! Sửa, hủy lớp và buổi học; rút và chuyển lớp.
use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::StatusCode,
};
use lms_domain::account::clean_email;
use lms_store::{PgPool, class_admin, transfer};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{
    Problem,
    auth::CurrentUser,
    class::{SessionInput, session},
    ids::Ids,
    input::{date, reason, text},
};

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct UpdateInput {
    version: i32,
    title: String,
    capacity: i32,
    starts_on: String,
    ends_on: String,
    instructor_emails: Vec<String>,
    coordinator_emails: Vec<String>,
}

/// Chữ thường, không trùng, tối đa 10.
fn emails(raw: &[String], field: &'static str) -> Result<Vec<String>, Problem> {
    let parsed: Option<Vec<String>> = raw.iter().map(|e| clean_email(e).map(str::to_lowercase)).collect();
    let mut parsed = parsed
        .filter(|e| e.len() <= 10)
        .ok_or_else(|| Problem::invalid().with_field(field, "Tối đa 10 email đúng dạng."))?;
    parsed.sort_unstable();
    parsed.dedup();
    Ok(parsed)
}

pub async fn update(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    body: Result<Json<UpdateInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let invalid = |field, message| Problem::invalid().with_field(field, message);
    if !(1..=1000).contains(&input.capacity) {
        return Err(invalid("capacity", "Sĩ số từ 1 đến 1000."));
    }
    let starts_on = date(&input.starts_on, "startsOn")?;
    let ends_on = date(&input.ends_on, "endsOn")?;
    if ends_on < starts_on {
        return Err(invalid("endsOn", "Ngày kết thúc phải từ ngày bắt đầu trở đi."));
    }
    let coordinator_emails = emails(&input.coordinator_emails, "coordinatorEmails")?;
    if coordinator_emails.is_empty() {
        return Err(invalid("coordinatorEmails", "Lớp cần ít nhất một điều phối viên."));
    }
    let new = class_admin::Update {
        version: input.version,
        title: text(&input.title, 1, 200, "title", "Tên lớp từ 1 đến 200 ký tự.")?.to_owned(),
        capacity: input.capacity,
        starts_on,
        ends_on,
        instructor_emails: emails(&input.instructor_emails, "instructorEmails")?,
        coordinator_emails,
    };
    Ok(Json(class_admin::update(&pool, user, class_id, &new).await?))
}

pub async fn add_session(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    body: Result<Json<SessionInput>, JsonRejection>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let view = class_admin::add_session(&pool, user, class_id, &session(input)?).await?;
    Ok((StatusCode::CREATED, Json(view)))
}

pub async fn update_session(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((class_id, session_id)): Ids<(Uuid, Uuid)>,
    body: Result<Json<SessionInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    Ok(Json(class_admin::update_session(&pool, user, class_id, session_id, &session(input)?).await?))
}

pub async fn cancel_session(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((class_id, session_id)): Ids<(Uuid, Uuid)>,
) -> Result<StatusCode, Problem> {
    class_admin::cancel_session(&pool, user, class_id, session_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReasonInput {
    reason: String,
}

pub async fn cancel(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    body: Result<Json<ReasonInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    Ok(Json(class_admin::cancel(&pool, user, class_id, reason(&input.reason)?).await?))
}

pub async fn withdraw(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(enrollment_id): Ids<Uuid>,
    body: Result<Json<ReasonInput>, JsonRejection>,
) -> Result<StatusCode, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    transfer::withdraw(&pool, user, enrollment_id, reason(&input.reason)?).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct TransferInput {
    class_id: Uuid,
    reason: String,
}

pub async fn transfer(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(enrollment_id): Ids<Uuid>,
    body: Result<Json<TransferInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let why = reason(&input.reason)?;
    let new = transfer::transfer(&pool, user, enrollment_id, input.class_id, why).await?;
    Ok(Json(json!({ "enrollmentId": new })))
}
