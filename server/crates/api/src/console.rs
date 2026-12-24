//! Bảng điều khiển của quản trị.
use axum::{
    Json,
    extract::{Query, State, rejection::QueryRejection},
    http::StatusCode,
    response::Response,
};
use lms_store::{PgPool, console};
use serde::Deserialize;
use serde_json::Value;

use crate::{
    Problem,
    auth::Admin,
    export,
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
    let status = certificate_status(&params)?;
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

pub async fn export_certificates(
    State(pool): State<PgPool>,
    Admin(actor): Admin,
    params: Result<Query<CertificateParams>, QueryRejection>,
) -> Result<Response, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let status = certificate_status(&params)?;
    let rows = console::export_certificates(&pool, actor, term(params.q.as_deref())?, status).await?;
    let titles = export::titles(&[
        "Mã", "Tình trạng", "Lý do", "Họ tên", "Email", "Mã lớp", "Khóa học", "Ngày cấp", "Hết hạn",
    ]);
    export::table("chung-chi", titles, rows).await
}

fn certificate_status(params: &CertificateParams) -> Result<Option<&str>, Problem> {
    choice(params.status.as_deref(), &["valid", "withdrawn", "replaced"], "status")
}
