//! Quản trị tài khoản và nhật ký.
use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
};
use lms_domain::account::{check_grant, clean_email};
use lms_store::{PgPool, admin, audit};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{
    Problem,
    auth::Admin,
    cursor::{self, Page},
    ids::Ids,
};

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct RoleGrant {
    role: String,
    organization_id: Option<Uuid>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct UserInput {
    email: String,
    full_name: String,
    roles: Vec<RoleGrant>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct RolesInput {
    roles: Vec<RoleGrant>,
}

#[derive(Deserialize)]
pub struct ListParams {
    cursor: Option<String>,
    q: Option<String>,
}

fn grants(input: Vec<RoleGrant>) -> Result<Vec<admin::Grant>, Problem> {
    let invalid = |message| Problem::invalid().with_field("roles", message);
    if input.len() > 10 {
        return Err(invalid("Tối đa 10 vai trò."));
    }
    input
        .into_iter()
        .map(|g| {
            check_grant(&g.role, g.organization_id.is_some()).map_err(invalid)?;
            Ok(admin::Grant { role: g.role, organization_id: g.organization_id })
        })
        .collect()
}

fn id_of(item: &Value) -> String {
    match &item["id"] {
        Value::String(id) => id.clone(),
        other => other.to_string(),
    }
}

pub async fn list_users(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    params: Result<Query<ListParams>, QueryRejection>,
) -> Result<Json<Page<Value>>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let query = params.q.unwrap_or_default();
    if query.chars().count() > 100 || query.contains('\0') {
        return Err(Problem::invalid().with_field("q", "Tối đa 100 ký tự."));
    }
    let after = cursor::decode::<Uuid>(params.cursor.as_deref())?;
    let users = admin::list_users(&pool, actor, &query, after, cursor::FETCH).await?;
    Ok(Json(cursor::page(users, id_of)))
}

pub async fn create_user(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    body: Result<Json<UserInput>, JsonRejection>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let email = clean_email(&input.email).ok_or_else(|| Problem::invalid().with_field("email", "Email sai dạng."))?;
    let name = input.full_name.trim();
    if name.is_empty() || name.chars().count() > 200 || name.chars().any(char::is_control) {
        return Err(Problem::invalid().with_field("fullName", "Họ tên từ 1 đến 200 ký tự."));
    }
    let user = admin::create_user(&pool, actor, email, name, &grants(input.roles)?).await?;
    Ok((StatusCode::CREATED, Json(user)))
}

pub async fn set_roles(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    Ids(user_id): Ids<Uuid>,
    body: Result<Json<RolesInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    Ok(Json(admin::set_roles(&pool, actor, user_id, &grants(input.roles)?).await?))
}

pub async fn reset_mfa(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    Ids(user_id): Ids<Uuid>,
) -> Result<StatusCode, Problem> {
    admin::reset_mfa(&pool, actor, user_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn list_audit(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    params: Result<Query<ListParams>, QueryRejection>,
) -> Result<Json<Page<Value>>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let before = cursor::decode::<i64>(params.cursor.as_deref())?;
    let entries = audit::list(&pool, actor, before, cursor::FETCH).await?;
    Ok(Json(cursor::page(entries, id_of)))
}
