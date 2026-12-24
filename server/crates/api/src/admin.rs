//! Quản trị tài khoản và nhật ký.
use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
    response::Response,
};
use lms_domain::account::{check_grant, clean_email};
use lms_store::{PgPool, admin, audit, profile};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{
    Problem,
    auth::Admin,
    export,
    ids::Ids,
    input::{choice, date, full_name, reason, term},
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

fn user_filter(params: &UserParams) -> Result<admin::Filter<'_>, Problem> {
    let status = choice(params.status.as_deref(), &["active", "disabled"], "status")?;
    Ok(admin::Filter {
        term: term(params.q.as_deref())?,
        role: choice(params.role.as_deref(), &ROLES, "role")?,
        disabled: status.map(|s| s == "disabled"),
    })
}

fn audit_filter(params: &AuditParams) -> Result<audit::Filter<'_>, Problem> {
    let day = |raw: Option<&str>, field| raw.filter(|v| !v.is_empty()).map(|v| date(v, field)).transpose();
    let action = params.action.as_deref().filter(|v| !v.is_empty());
    if action.is_some_and(|a| a.chars().count() > 60 || a.contains('\0')) {
        return Err(Problem::invalid().with_field("action", "Tối đa 60 ký tự."));
    }
    Ok(audit::Filter {
        term: term(params.q.as_deref())?,
        action,
        from: day(params.from.as_deref(), "from")?,
        to: day(params.to.as_deref(), "to")?,
    })
}

pub async fn export_users(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    params: Result<Query<UserParams>, QueryRejection>,
) -> Result<Response, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let rows = admin::export_users(&pool, actor, &user_filter(&params)?).await?;
    let titles = export::titles(&["Họ tên", "Email", "Vai trò", "Xác thực hai lớp", "Trạng thái", "Ngày tạo"]);
    export::table("tai-khoan", titles, rows).await
}

pub async fn export_audit(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    params: Result<Query<AuditParams>, QueryRejection>,
) -> Result<Response, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let rows = audit::export(&pool, actor, &audit_filter(&params)?).await?;
    let titles = export::titles(&["Thời điểm", "Người làm", "Hành động", "Đối tượng", "Mã", "Chi tiết"]);
    export::table("nhat-ky", titles, rows).await
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ProfileInput {
    full_name: String,
    email: String,
    reason: String,
}

pub async fn update_profile(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    Ids(user_id): Ids<Uuid>,
    body: Result<Json<ProfileInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let email = clean_email(&input.email).ok_or_else(|| Problem::invalid().with_field("email", "Email sai dạng."))?;
    let name = full_name(&input.full_name)?;
    let reason = reason(&input.reason)?;
    Ok(Json(profile::admin_update(&pool, actor, user_id, name, email, reason).await?))
}

pub async fn list_users(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    page: Page,
    params: Result<Query<UserParams>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let filter = user_filter(&params)?;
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
    let name = full_name(&input.full_name)?;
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
    let filter = audit_filter(&params)?;
    Ok(page.respond(audit::list(&pool, actor, &filter, page.window()).await?))
}
