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
    ids::Ids,
    input::{choice, date, reason, term},
    paging::Page,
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
#[serde(deny_unknown_fields)]
pub struct StatusInput {
    disabled: bool,
    reason: String,
}

#[derive(Deserialize)]
pub struct UserParams {
    q: Option<String>,
    role: Option<String>,
    status: Option<String>,
}

#[derive(Deserialize)]
pub struct AuditParams {
    q: Option<String>,
    action: Option<String>,
    from: Option<String>,
    to: Option<String>,
}

const ROLES: [&str; 7] = ["learner", "instructor", "coordinator", "course_owner", "employer", "finance", "admin"];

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

pub async fn list_users(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    page: Page,
    params: Result<Query<UserParams>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let status = choice(params.status.as_deref(), &["active", "disabled"], "status")?;
    let filter = admin::Filter {
        term: term(params.q.as_deref())?,
        role: choice(params.role.as_deref(), &ROLES, "role")?,
        disabled: status.map(|s| s == "disabled"),
    };
    Ok(page.respond(admin::list_users(&pool, actor, &filter, page.window()).await?))
}

pub async fn user_enrollments(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    Ids(user_id): Ids<Uuid>,
    page: Page,
) -> Result<Json<Value>, Problem> {
    Ok(page.respond(admin::user_enrollments(&pool, actor, user_id, page.window()).await?))
}

pub async fn set_status(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    Ids(user_id): Ids<Uuid>,
    body: Result<Json<StatusInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let reason = reason(&input.reason)?;
    Ok(Json(admin::set_status(&pool, actor, user_id, input.disabled, reason).await?))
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
    page: Page,
    params: Result<Query<AuditParams>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let day = |raw: Option<&str>, field| raw.filter(|v| !v.is_empty()).map(|v| date(v, field)).transpose();
    let action = params.action.as_deref().filter(|v| !v.is_empty());
    if action.is_some_and(|a| a.chars().count() > 60 || a.contains('\0')) {
        return Err(Problem::invalid().with_field("action", "Tối đa 60 ký tự."));
    }
    let filter = audit::Filter {
        term: term(params.q.as_deref())?,
        action,
        from: day(params.from.as_deref(), "from")?,
        to: day(params.to.as_deref(), "to")?,
    };
    Ok(page.respond(audit::list(&pool, actor, &filter, page.window()).await?))
}
