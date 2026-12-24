//! Khóa tiên quyết, ô tìm khóa và lộ trình học.
use std::collections::HashSet;

use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
};
use lms_domain::account::clean_email;
use lms_store::{PgPool, path, path_learner, requirement};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{
    Problem,
    auth::CurrentUser,
    ids::Ids,
    input::{choice, date, term, text},
    paging::Page,
};

#[derive(Deserialize)]
pub struct ListParams {
    q: Option<String>,
    retired: Option<String>,
    state: Option<String>,
}

type Params = Result<Query<ListParams>, QueryRejection>;

pub async fn search_courses(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Params,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let q = term(params.q.as_deref())?;
    Ok(page.respond(requirement::search_courses(&pool, user, q, page.window()).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct RequirementsInput {
    course_ids: Vec<Uuid>,
}

pub async fn save_requirements(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(course_id): Ids<Uuid>,
    body: Result<Json<RequirementsInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(mut input) = body.map_err(|_| Problem::invalid())?;
    if input.course_ids.len() > 20 {
        return Err(Problem::invalid().with_field("courseIds", "Tối đa 20 khóa."));
    }
    input.course_ids.sort_unstable();
    input.course_ids.dedup();
    Ok(Json(requirement::save(&pool, user, course_id, &input.course_ids).await?))
}

pub async fn list(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Params,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let retired = choice(params.retired.as_deref(), &["true", "false"], "retired")? == Some("true");
    let q = term(params.q.as_deref())?;
    Ok(page.respond(path::list(&pool, user, q, retired, page.window()).await?))
}

pub async fn get(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(path_id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    Ok(Json(path::get(&pool, user, path_id).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct CourseInput {
    course_id: Uuid,
    required: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct PathInput {
    row_version: Option<i32>,
    code: String,
    title: String,
    summary: String,
    courses: Vec<CourseInput>,
}

fn path_data(input: PathInput) -> Result<path::PathData, Problem> {
    let invalid = |field, message| Problem::invalid().with_field(field, message);
    let code = input.code.as_str();
    let shaped = (2..=40).contains(&code.len())
        && !code.starts_with('-')
        && code.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'-');
    if !shaped {
        return Err(invalid("code", "Mã từ 2 đến 40 ký tự: chữ hoa, số, gạch ngang."));
    }
    let mut seen = HashSet::new();
    if !(1..=50).contains(&input.courses.len()) || !input.courses.iter().all(|c| seen.insert(c.course_id)) {
        return Err(invalid("courses", "Từ 1 đến 50 khóa, không trùng nhau."));
    }
    Ok(path::PathData {
        code: code.to_owned(),
        title: text(&input.title, 3, 200, "title", "Tên từ 3 đến 200 ký tự.")?.to_owned(),
        summary: text(&input.summary, 0, 2000, "summary", "Mô tả tối đa 2000 ký tự.")?.to_owned(),
        courses: input.courses.iter().map(|c| (c.course_id, c.required)).collect(),
    })
}

pub async fn create(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    body: Result<Json<PathInput>, JsonRejection>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let view = path::create(&pool, user, &path_data(input)?).await?;
    Ok((StatusCode::CREATED, Json(view)))
}

pub async fn save(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(path_id): Ids<Uuid>,
    body: Result<Json<PathInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let row_version =
        input.row_version.ok_or_else(|| Problem::invalid().with_field("rowVersion", "Thiếu số phiên bản khi sửa."))?;
    Ok(Json(path::save(&pool, user, path_id, row_version, &path_data(input)?).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RetireInput {
    retired: bool,
}

pub async fn retire(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(path_id): Ids<Uuid>,
    body: Result<Json<RetireInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    Ok(Json(path::retire(&pool, user, path_id, input.retired).await?))
}

pub async fn learners(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(path_id): Ids<Uuid>,
    page: Page,
    params: Params,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let state = choice(params.state.as_deref(), &["behind", "active", "done"], "state")?;
    let q = term(params.q.as_deref())?;
    Ok(page.respond(path_learner::learners(&pool, user, path_id, q, state, page.window()).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct AssignInput {
    emails: Vec<String>,
    due_on: Option<String>,
}

pub async fn assign(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(path_id): Ids<Uuid>,
    body: Result<Json<AssignInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let invalid = |message| Problem::invalid().with_field("emails", message);
    if !(1..=500).contains(&input.emails.len()) {
        return Err(invalid("Từ 1 đến 500 email."));
    }
    let due_on = input.due_on.as_deref().map(|d| date(d, "dueOn")).transpose()?;
    let mut seen = HashSet::new();
    let mut emails = Vec::with_capacity(input.emails.len());
    for raw in &input.emails {
        let email = clean_email(raw).ok_or_else(|| invalid("Có email sai dạng."))?;
        if seen.insert(email.to_lowercase()) {
            emails.push(email.to_owned());
        }
    }
    let result = path_learner::assign(&pool, user, path_id, &emails, due_on).await?;
    Ok(Json(json!({ "assigned": result.assigned, "unknown": result.unknown })))
}

pub async fn unassign(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((path_id, user_id)): Ids<(Uuid, Uuid)>,
) -> Result<StatusCode, Problem> {
    path_learner::unassign(&pool, user, path_id, user_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn mine(State(pool): State<PgPool>, CurrentUser(user): CurrentUser) -> Result<Json<Value>, Problem> {
    Ok(Json(path_learner::mine(&pool, user).await?))
}
