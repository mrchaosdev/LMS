//! Doanh nghiệp và người đại diện.
use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
};
use lms_store::{PgPool, StoreError, organization};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{
    Problem,
    auth::CurrentUser,
    ids::Ids,
    input::{choice, term, text},
    paging::Page,
    seat::{Person, person},
};

#[derive(Deserialize)]
pub struct ListParams {
    q: Option<String>,
    status: Option<String>,
}

pub async fn list(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Result<Query<ListParams>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let status = choice(params.status.as_deref(), &["active", "inactive"], "status")?;
    let q = term(params.q.as_deref())?;
    Ok(page.respond(organization::list(&pool, user, q, status, page.window()).await?))
}

pub async fn detail(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    Ok(Json(organization::detail(&pool, user, id).await?))
}

fn fields<'a>(name: &'a str, tax_code: Option<&'a str>) -> Result<(&'a str, Option<&'a str>), Problem> {
    let name = text(name, 1, 300, "name", "Tên từ 1 đến 300 ký tự.")?;
    let tax_code = text(tax_code.unwrap_or_default(), 0, 20, "taxCode", "Mã số thuế tối đa 20 ký tự.")?;
    Ok((name, Some(tax_code).filter(|v| !v.is_empty())))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Input {
    name: String,
    tax_code: Option<String>,
}

pub async fn create(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    body: Result<Json<Input>, JsonRejection>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let (name, tax_code) = fields(&input.name, input.tax_code.as_deref())?;
    Ok((StatusCode::CREATED, Json(organization::create(&pool, user, name, tax_code).await?)))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct UpdateInput {
    name: String,
    tax_code: Option<String>,
    active: bool,
}

pub async fn update(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Result<Json<UpdateInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let (name, tax_code) = fields(&input.name, input.tax_code.as_deref())?;
    Ok(Json(organization::update(&pool, user, id, name, tax_code, input.active).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Representatives {
    people: Vec<Person>,
}

pub async fn set_representatives(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Result<Json<Representatives>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let invalid = |message| Problem::invalid().with_field("people", message);
    if input.people.len() > 20 {
        return Err(invalid("Tối đa 20 người đại diện."));
    }
    // Lỗi theo vị trí trong mảng gửi lên, từ 0, nên kiểm trước khi sắp xếp.
    let mut people = Vec::with_capacity(input.people.len());
    let mut bad = Vec::new();
    for (index, raw) in input.people.iter().enumerate() {
        match person(raw) {
            Ok(found) => people.push(found),
            Err((_, message)) => bad.push((index, message)),
        }
    }
    if !bad.is_empty() {
        return Err(StoreError::People(bad).into());
    }
    // Trùng email chỉ tính một người; thứ tự cố định để hai lần gửi không khóa chéo nhau.
    people.sort_by_key(|p| p.email.to_lowercase());
    people.dedup_by_key(|p| p.email.to_lowercase());
    Ok(Json(organization::set_representatives(&pool, user, id, &people).await?))
}
