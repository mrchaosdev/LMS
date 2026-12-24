//! Công bố kết quả và chứng chỉ, gồm trang tra công khai.
use std::collections::HashSet;

use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::{StatusCode, header},
    response::IntoResponse,
};
use lms_store::{PgPool, StoreError, certificate, release};
use qrcode::{QrCode, render::svg};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{
    AppState, Problem,
    auth::CurrentUser,
    ids::Ids,
    input::{full_name, reason},
    limit::{self, ClientIp, Rule},
};

const VERIFY: Rule = Rule::per_minute("certificate_verify", 60);
const QR: Rule = Rule::per_minute("certificate_qr", 60);

/// Trang xác minh của ứng dụng; dùng cho mã QR và thư báo.
pub(crate) fn verify_url(app_origin: &str, code: &str) -> String {
    format!("{app_origin}/chung-chi/{code}")
}

pub async fn preview(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    let (ready, held) = release::preview(&pool, user, class_id).await?;
    let ready: Vec<Value> =
        ready.iter().map(|c| json!({ "enrollmentId": c.enrollment_id, "fullName": c.full_name })).collect();
    let held: Vec<Value> = held
        .into_iter()
        .map(|c| json!({ "enrollmentId": c.enrollment_id, "fullName": c.full_name, "reasons": c.reasons }))
        .collect();
    Ok(Json(json!({ "ready": ready, "held": held })))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ReleaseInput {
    enrollment_ids: Vec<Uuid>,
}

pub async fn release(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    body: Result<Json<ReleaseInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let ids = input.enrollment_ids;
    let mut seen = HashSet::new();
    if ids.is_empty() || ids.len() > 1000 || !ids.iter().all(|id| seen.insert(id)) {
        return Err(Problem::invalid().with_field("enrollmentIds", "Từ 1 đến 1000 người, không trùng."));
    }
    let result = release::release(&pool, user, class_id, &ids).await?;
    Ok(Json(json!({ "released": result.released, "held": result.held })))
}

/// Mã sai độ dài thì không cần hỏi database.
fn shaped(code: &str) -> Result<&str, Problem> {
    let ok = (20..=64).contains(&code.len()) && code.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    ok.then_some(code).ok_or_else(|| StoreError::NotFound.into())
}

pub async fn verify(
    State(state): State<AppState>,
    ip: ClientIp,
    Ids(code): Ids<String>,
) -> Result<Json<Value>, Problem> {
    limit::take(&state.pool, VERIFY, &ip.key()).await?;
    Ok(Json(certificate::verify(&state.pool, shaped(&code)?).await?))
}

pub async fn qr(
    State(state): State<AppState>,
    ip: ClientIp,
    Ids(code): Ids<String>,
) -> Result<impl IntoResponse, Problem> {
    limit::take(&state.pool, QR, &ip.key()).await?;
    let code = shaped(&code)?;
    if !certificate::exists(&state.pool, code).await? {
        return Err(StoreError::NotFound.into());
    }
    let image = QrCode::new(verify_url(&state.config.app_origin, code).as_bytes())
        .map_err(Problem::internal)?
        .render::<svg::Color>()
        .min_dimensions(200, 200)
        .build();
    Ok(([(header::CONTENT_TYPE, "image/svg+xml")], image))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct WithdrawInput {
    reason: String,
}

pub async fn withdraw(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(code): Ids<String>,
    body: Result<Json<WithdrawInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let reason = reason(&input.reason)?;
    Ok(Json(certificate::withdraw(&pool, user, shaped(&code)?, reason).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ReissueInput {
    full_name: String,
    reason: String,
}

pub async fn reissue(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(code): Ids<String>,
    body: Result<Json<ReissueInput>, JsonRejection>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let (name, reason) = (full_name(&input.full_name)?, reason(&input.reason)?);
    let view = certificate::reissue(&pool, user, shaped(&code)?, name, reason).await?;
    Ok((StatusCode::CREATED, Json(view)))
}
