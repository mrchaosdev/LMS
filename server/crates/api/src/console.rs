//! Bảng điều khiển của quản trị.
use axum::{
    Json,
    extract::{Query, State, rejection::QueryRejection},
    http::StatusCode,
};
use lms_store::{PgPool, console};
use serde::Deserialize;
use serde_json::Value;

use crate::{
    Problem,
    auth::Admin,
    ids::Ids,
    input::{choice, term},
    paging::Page,
};

#[derive(Deserialize)]
pub struct CertificateParams {
    q: Option<String>,
    status: Option<String>,
}

pub async fn overview(State(pool): State<PgPool>, Admin(actor): Admin) -> Result<Json<Value>, Problem> {
    Ok(Json(console::overview(&pool, actor).await?))
}

pub async fn certificates(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    page: Page,
    params: Result<Query<CertificateParams>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let status = choice(params.status.as_deref(), &["valid", "withdrawn", "replaced"], "status")?;
    let q = term(params.q.as_deref())?;
    let listing = console::certificates(&pool, actor, q, status, page.window()).await?;
    Ok(page.respond(listing))
}

pub async fn failed_jobs(State(pool): State<PgPool>, Admin(actor): Admin, page: Page) -> Result<Json<Value>, Problem> {
    Ok(page.respond(console::failed_jobs(&pool, actor, page.window()).await?))
}

pub async fn retry_job(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    Ids(job_id): Ids<i64>,
) -> Result<StatusCode, Problem> {
    console::retry_job(&pool, actor, job_id).await?;
    Ok(StatusCode::NO_CONTENT)
}
