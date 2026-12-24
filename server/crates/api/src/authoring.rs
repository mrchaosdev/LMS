//! Khóa, phiên bản, mục lục và điều kiện.
use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
};
use lms_domain::account::clean_email;
use lms_store::{PgPool, version, workspace};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{
    AppState, Problem, asset,
    auth::CurrentUser,
    ids::Ids,
    input::{reason, term, text},
    paging::Page,
};

type Body<T> = Result<Json<T>, JsonRejection>;

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct CourseInput {
    code: String,
    title: String,
    owner_email: Option<String>,
}

fn is_code(code: &str) -> bool {
    (2..=40).contains(&code.len())
        && !code.starts_with('-')
        && code.bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'-')
}

fn email<'a>(raw: &'a str, field: &'static str) -> Result<&'a str, Problem> {
    clean_email(raw).ok_or_else(|| Problem::invalid().with_field(field, "Email sai dạng."))
}

pub async fn create_course(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    body: Body<CourseInput>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if !is_code(&input.code) {
        return Err(Problem::invalid().with_field("code", "Mã từ 2 đến 40 ký tự: chữ hoa, số và gạch ngang."));
    }
    let title = text(&input.title, 3, 200, "title", "Tên khóa từ 3 đến 200 ký tự.")?;
    let owner = input.owner_email.as_deref().map(|e| email(e, "ownerEmail")).transpose()?;
    let view = workspace::create(&pool, user, &input.code, title, owner).await?;
    Ok((StatusCode::CREATED, Json(view)))
}

pub async fn workspace(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(course_id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    Ok(Json(workspace::get(&pool, user, course_id).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OwnerInput {
    email: String,
    reason: String,
}

pub async fn set_owner(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(course_id): Ids<Uuid>,
    body: Body<OwnerInput>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let owner = email(&input.email, "email")?;
    Ok(Json(workspace::set_owner(&pool, user, course_id, owner, reason(&input.reason)?).await?))
}

pub async fn create_draft(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(course_id): Ids<Uuid>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    Ok((StatusCode::CREATED, Json(workspace::create_draft(&pool, user, course_id).await?)))
}

pub async fn delete_draft(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(version_id): Ids<Uuid>,
) -> Result<StatusCode, Problem> {
    let orphaned = workspace::delete_draft(&state.pool, user, version_id).await?;
    asset::discard(&state.config, orphaned).await;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub struct ReviewParams {
    q: Option<String>,
}

pub async fn reviews(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Result<Query<ReviewParams>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let listing = version::reviews(&pool, user, term(params.q.as_deref())?, page.window()).await?;
    Ok(page.respond(listing))
}

pub async fn version(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(version_id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    Ok(Json(version::get(&pool, user, version_id).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Chapter {
    title: String,
    lesson_ids: Vec<Uuid>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct OutlineInput {
    row_version: i32,
    chapters: Vec<Chapter>,
}

pub async fn save_outline(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(version_id): Ids<Uuid>,
    body: Body<OutlineInput>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let invalid = |message| Problem::invalid().with_field("chapters", message);
    if input.chapters.len() > 100 {
        return Err(invalid("Tối đa 100 chương."));
    }
    let mut chapters: Vec<(String, Vec<Uuid>)> = Vec::with_capacity(input.chapters.len());
    for chapter in input.chapters {
        let title = text(&chapter.title, 1, 200, "chapters", "Tên chương từ 1 đến 200 ký tự.")?.to_owned();
        if !(1..=200).contains(&chapter.lesson_ids.len()) {
            return Err(invalid("Mỗi chương từ 1 đến 200 bài."));
        }
        if chapters.iter().any(|(t, _)| *t == title) {
            return Err(invalid("Hai chương trùng tên."));
        }
        chapters.push((title, chapter.lesson_ids));
    }
    Ok(Json(version::save_outline(&pool, user, version_id, input.row_version, &chapters).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct CriterionInput {
    id: Option<Uuid>,
    label: String,
    kind: String,
    required: bool,
    min_percent: Option<i32>,
    exam_id: Option<Uuid>,
    assignment_id: Option<Uuid>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct CriteriaInput {
    row_version: i32,
    items: Vec<CriterionInput>,
}

fn criteria(items: Vec<CriterionInput>) -> Result<Vec<version::Criterion>, Problem> {
    if items.len() > 30 {
        return Err(Problem::invalid().with_field("items", "Tối đa 30 điều kiện."));
    }
    let mut checked: Vec<version::Criterion> = Vec::with_capacity(items.len());
    for (index, item) in items.into_iter().enumerate() {
        let invalid = |field: &str, message| Problem::invalid().with_key(format!("items.{index}.{field}"), message);
        let label = text(&item.label, 1, 200, "label", "")
            .map_err(|_| invalid("label", "Tên điều kiện từ 1 đến 200 ký tự."))?
            .to_owned();
        if !["lessons", "attendance", "practical", "exam", "manual", "assignment"].contains(&item.kind.as_str()) {
            return Err(invalid("kind", "Loại điều kiện không tồn tại."));
        }
        if item.min_percent.is_some_and(|p| item.kind != "attendance" || !(1..=100).contains(&p)) {
            return Err(invalid("minPercent", "Chỉ cho chuyên cần, từ 1 đến 100."));
        }
        if item.exam_id.is_some() != (item.kind == "exam") {
            return Err(invalid("examId", "Chỉ điều kiện bài thi trỏ tới bài thi, và bắt buộc."));
        }
        if item.assignment_id.is_some() != (item.kind == "assignment") {
            return Err(invalid("assignmentId", "Chỉ điều kiện bài nộp trỏ tới bài nộp, và bắt buộc."));
        }
        if ["lessons", "attendance"].contains(&item.kind.as_str()) && checked.iter().any(|c| c.kind == item.kind) {
            return Err(invalid("kind", "Loại điều kiện này tối đa một."));
        }
        if item.id.is_some() && checked.iter().any(|c| c.id == item.id) {
            return Err(invalid("id", "Điều kiện bị lặp."));
        }
        checked.push(version::Criterion {
            id: item.id,
            label,
            kind: item.kind,
            required: item.required,
            min_percent: item.min_percent,
            exam_id: item.exam_id,
            assignment_id: item.assignment_id,
        });
    }
    Ok(checked)
}

pub async fn save_criteria(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(version_id): Ids<Uuid>,
    body: Body<CriteriaInput>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let items = criteria(input.items)?;
    Ok(Json(version::save_criteria(&pool, user, version_id, input.row_version, &items).await?))
}
