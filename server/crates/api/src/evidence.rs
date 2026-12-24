//! Điểm danh, kết quả ghi tay, miễn điều kiện và lịch sử bằng chứng.
use std::collections::HashSet;

use axum::{Json, extract::{State, rejection::JsonRejection}, http::StatusCode};
use lms_store::{PgPool, evidence};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{
    Problem,
    auth::CurrentUser,
    ids::Ids,
    input::{reason, text},
};

pub async fn attendance(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((class_id, session_id)): Ids<(Uuid, Uuid)>,
) -> Result<Json<Vec<Value>>, Problem> {
    Ok(Json(evidence::attendance(&pool, user, class_id, session_id).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Entry {
    enrollment_id: Uuid,
    present: bool,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct AttendanceInput {
    entries: Vec<Entry>,
}

pub async fn save_attendance(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((class_id, session_id)): Ids<(Uuid, Uuid)>,
    body: Result<Json<AttendanceInput>, JsonRejection>,
) -> Result<StatusCode, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let mut seen = HashSet::new();
    if input.entries.is_empty()
        || input.entries.len() > 1000
        || !input.entries.iter().all(|e| seen.insert(e.enrollment_id))
    {
        return Err(Problem::invalid().with_field("entries", "Từ 1 đến 1000 dòng, mỗi học viên một dòng."));
    }
    let (ids, present): (Vec<Uuid>, Vec<bool>) = input.entries.iter().map(|e| (e.enrollment_id, e.present)).unzip();
    evidence::save_attendance(&pool, user, class_id, session_id, &ids, &present).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct RecordInput {
    criterion_id: Uuid,
    status: String,
    note: Option<String>,
}

pub async fn record(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(enrollment_id): Ids<Uuid>,
    body: Result<Json<RecordInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if !["met", "failed"].contains(&input.status.as_str()) {
        return Err(Problem::invalid().with_field("status", "Chỉ nhận đạt hoặc không đạt."));
    }
    let note = text(input.note.as_deref().unwrap_or_default(), 0, 2000, "note", "Ghi chú tối đa 2000 ký tự.")?;
    let note = (!note.is_empty()).then_some(note);
    Ok(Json(evidence::record(&pool, user, enrollment_id, input.criterion_id, &input.status, note).await?))
}

pub async fn history(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((enrollment_id, criterion_id)): Ids<(Uuid, Uuid)>,
) -> Result<Json<Vec<Value>>, Problem> {
    Ok(Json(evidence::history(&pool, user, enrollment_id, criterion_id).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ExemptInput {
    criterion_id: Uuid,
    reason: String,
}

pub async fn exempt(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(enrollment_id): Ids<Uuid>,
    body: Result<Json<ExemptInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let reason = reason(&input.reason)?;
    Ok(Json(evidence::exempt(&pool, user, enrollment_id, input.criterion_id, reason).await?))
}
