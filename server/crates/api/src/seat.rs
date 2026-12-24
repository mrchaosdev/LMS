//! Chỗ học: xem, gán, nhập Excel, thay, thu và gửi lại thư.
use axum::{
    Json,
    body::Bytes,
    extract::{Query, State, rejection::{BytesRejection, JsonRejection, QueryRejection}},
    http::{HeaderMap, StatusCode},
};
use lms_domain::account::clean_email;
use lms_store::{PgPool, enrollment::NewLearner, seat};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::{
    Problem,
    auth::CurrentUser,
    ids::{self, Ids},
    import,
    input::{choice, term},
    limit::{self, Rule},
    paging::Page,
};

const RESEND: Rule = Rule::per_hour("invitation_resend", 3);

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Person {
    email: String,
    full_name: String,
}

/// Người đã kiểm; lỗi trả (trường, câu lỗi).
pub fn person(raw: &Person) -> Result<NewLearner, (&'static str, &'static str)> {
    let email = clean_email(&raw.email).ok_or(("email", "Email sai dạng."))?;
    let name = raw.full_name.trim();
    if name.is_empty() || name.chars().count() > 200 || name.chars().any(char::is_control) {
        return Err(("fullName", "Họ tên từ 1 đến 200 ký tự."));
    }
    Ok(NewLearner { email: email.to_owned(), full_name: name.to_owned() })
}

#[derive(Deserialize)]
pub struct ListParams {
    q: Option<String>,
    state: Option<String>,
}

pub async fn list(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(order_id): Ids<Uuid>,
    page: Page,
    params: Result<Query<ListParams>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let state = choice(params.state.as_deref(), &["unassigned", "invited", "learning", "completed"], "state")?;
    let q = term(params.q.as_deref())?;
    Ok(page.respond(seat::list(&pool, user, order_id, q, state, page.window()).await?))
}

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct AssignInput {
    people: Vec<Person>,
}

pub async fn assign(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(order_id): Ids<Uuid>,
    headers: HeaderMap,
    body: Result<Json<AssignInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let key = ids::idempotency_key(&headers)?;
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if input.people.is_empty() || input.people.len() > 5000 {
        return Err(Problem::invalid().with_field("people", "Từ 1 đến 5000 người mỗi lần."));
    }
    let request = ids::idempotent(key, &("assignSeats", order_id, &input))?;
    let mut people = Vec::with_capacity(input.people.len());
    let mut bad = Vec::new();
    for (index, raw) in input.people.iter().enumerate() {
        match person(raw) {
            Ok(found) => people.push(found),
            Err((_, message)) => bad.push((index, message)),
        }
    }
    if !bad.is_empty() {
        return Err(lms_store::StoreError::People(bad).into());
    }
    Ok(Json(seat::assign(&pool, user, order_id, &people, request).await?))
}

pub async fn preview_import(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(order_id): Ids<Uuid>,
    body: Result<Bytes, BytesRejection>,
) -> Result<Json<import::Preview>, Problem> {
    let (available, assigned) = seat::import_context(&pool, user, order_id).await?;
    let bytes = body.map_err(|_| Problem::file_rejected(import::TOO_BIG))?;
    let rows = tokio::task::spawn_blocking(move || import::parse(&bytes))
        .await
        // Bộ đọc file có panic thì cũng chỉ là file hỏng.
        .map_err(|_| Problem::file_rejected("Không đọc được file."))?
        .map_err(Problem::file_rejected)?;
    Ok(Json(import::preview(rows, &assigned, available)))
}

pub async fn replace(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(seat_id): Ids<Uuid>,
    body: Result<Json<Person>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let input = person(&input).map_err(|(field, message)| Problem::invalid().with_field(field, message))?;
    Ok(Json(seat::replace(&pool, user, seat_id, &input).await?))
}

pub async fn release(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(seat_id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    Ok(Json(seat::release(&pool, user, seat_id).await?))
}

pub async fn resend(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(seat_id): Ids<Uuid>,
) -> Result<StatusCode, Problem> {
    // Kiểm quyền trước khi tính lượt, để người ngoài không làm cạn lượt của chỗ người khác.
    seat::resend(&pool, user, seat_id, false).await?;
    limit::take(&pool, RESEND, &seat_id.to_string()).await?;
    seat::resend(&pool, user, seat_id, true).await?;
    Ok(StatusCode::ACCEPTED)
}
