//! Đơn đào tạo và báo cáo Excel của đơn.
use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::{HeaderMap, StatusCode, header},
    response::IntoResponse,
};
use lms_store::{PgPool, order};
use rust_xlsxwriter::{Workbook, XlsxError};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::{
    Problem,
    auth::CurrentUser,
    ids::{self, Ids},
    input::{choice, date, reason, term},
    paging::Page,
};

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct OrderInput {
    organization_id: Uuid,
    class_id: Uuid,
    seats_total: i32,
    unit_price_vnd: i64,
    expires_on: String,
    registration_id: Option<Uuid>,
}

/// Đủ cho mọi đơn thật, và tổng tiền 5.000 chỗ không tràn số.
const MAX_PRICE: i64 = 1_000_000_000_000;

pub async fn create(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    headers: HeaderMap,
    body: Result<Json<OrderInput>, JsonRejection>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let key = ids::idempotency_key(&headers)?;
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let request = ids::idempotent(key, &("createOrder", &input))?;
    if !(1..=5000).contains(&input.seats_total) {
        return Err(Problem::invalid().with_field("seatsTotal", "Số chỗ từ 1 đến 5000."));
    }
    if !(0..=MAX_PRICE).contains(&input.unit_price_vnd) {
        return Err(Problem::invalid().with_field("unitPriceVnd", "Đơn giá không hợp lệ."));
    }
    let new = order::NewOrder {
        organization_id: input.organization_id,
        class_id: input.class_id,
        seats_total: input.seats_total,
        unit_price_vnd: input.unit_price_vnd,
        expires_on: date(&input.expires_on, "expiresOn")?,
        registration_id: input.registration_id,
    };
    Ok((StatusCode::CREATED, Json(order::create(&pool, user, &new, request).await?)))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListParams {
    q: Option<String>,
    status: Option<String>,
    organization_id: Option<Uuid>,
}

pub async fn list(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Result<Query<ListParams>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let statuses = ["quoted", "confirmed", "paid", "cancelled", "refunded"];
    let filter = order::Filter {
        term: term(params.q.as_deref())?,
        status: choice(params.status.as_deref(), &statuses, "status")?,
        organization_id: params.organization_id,
    };
    Ok(page.respond(order::list(&pool, user, &filter, page.window()).await?))
}

pub async fn detail(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    Ok(Json(order::get(&pool, user, id).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct UpdateInput {
    expires_on: String,
    reason: String,
}

pub async fn update(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Result<Json<UpdateInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let expires_on = date(&input.expires_on, "expiresOn")?;
    Ok(Json(order::update(&pool, user, id, expires_on, reason(&input.reason)?).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct StatusInput {
    status: String,
    reason: String,
}

pub async fn set_status(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Result<Json<StatusInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if !["confirmed", "cancelled"].contains(&input.status.as_str()) {
        return Err(Problem::invalid().with_field("status", "Tình trạng không hợp lệ."));
    }
    Ok(Json(order::set_status(&pool, user, id, &input.status, reason(&input.reason)?).await?))
}

/// Mọi ô chữ ghi dạng chuỗi nên không thành công thức. Cột kết quả chỉ có khi đã công bố.
fn workbook(rows: &[order::ReportRow]) -> Result<Vec<u8>, XlsxError> {
    let published = rows.iter().any(|r| r.passed.is_some());
    let mut book = Workbook::new();
    let sheet = book.add_worksheet();
    let mut titles = vec!["Chỗ", "Họ tên", "Email", "Trạng thái"];
    if published {
        titles.extend(["Kết quả", "Mã chứng chỉ"]);
    }
    for (column, title) in (0_u16..).zip(&titles) {
        sheet.write_string(0, column, *title)?;
    }
    for (line, row) in (1_u32..).zip(rows) {
        sheet.write_number(line, 0, row.position)?;
        let state = match row.state.as_str() {
            "invited" => "Đã mời",
            "learning" => "Đang học",
            "completed" => "Đã xong",
            _ => "Chưa gán",
        };
        sheet.write_string(line, 1, row.full_name.as_deref().unwrap_or_default())?;
        sheet.write_string(line, 2, row.email.as_deref().unwrap_or_default())?;
        sheet.write_string(line, 3, state)?;
        if published {
            let result = row.passed.map_or("", |passed| if passed { "Đạt" } else { "Không đạt" });
            sheet.write_string(line, 4, result)?;
            sheet.write_string(line, 5, row.certificate_code.as_deref().unwrap_or_default())?;
        }
    }
    book.save_to_buffer()
}

pub async fn report(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
) -> Result<impl IntoResponse, Problem> {
    let (number, rows) = order::report(&pool, user, id).await?;
    let file = tokio::task::spawn_blocking(move || workbook(&rows))
        .await
        .map_err(Problem::internal)?
        .map_err(Problem::internal)?;
    let safe: String = number.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').collect();
    let headers = [
        (header::CONTENT_TYPE, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet".to_owned()),
        (header::CONTENT_DISPOSITION, format!("attachment; filename=\"bao-cao-{safe}.xlsx\"")),
        (header::X_CONTENT_TYPE_OPTIONS, "nosniff".to_owned()),
    ];
    Ok((headers, file))
}
