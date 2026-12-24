//! Đăng ký giữ chỗ.
use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::{HeaderMap, StatusCode},
};
use hmac::{Hmac, KeyInit, Mac};
use lms_domain::account::clean_email;
use lms_store::{PgPool, registration};
use serde::Deserialize;
use serde_json::{Value, json};
use sha2::Sha256;
use uuid::Uuid;

use crate::{
    AppState, Problem,
    auth::CurrentUser,
    class,
    ids::Ids,
    input::{choice, term, text},
    limit::{self, ClientIp, Rule},
    paging::Page,
};

const SUBMIT: Rule = Rule::per_15_minutes("registration", 5);
/// Theo email nhận thư, để không ai mượn máy chủ gửi thư dồn dập cho người khác.
const SUBMIT_EMAIL: Rule = Rule::per_15_minutes("registration_email", 5);

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Input {
    course_slug: String,
    class_id: Option<Uuid>,
    full_name: String,
    email: String,
    phone: String,
    company: Option<String>,
    seats: Option<i32>,
    note: Option<String>,
    consent: bool,
    website: Option<String>,
}

/// Mã tham chiếu suy từ khóa chống gửi trùng bằng khóa của máy chủ: gửi lại ra đúng mã cũ,
/// còn người ngoài không đoán được mã nào khác.
fn reference(secret: &[u8; 32], key: Uuid) -> Result<String, Problem> {
    const ALPHABET: &[u8; 32] = b"23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    let mut mac = Hmac::<Sha256>::new_from_slice(secret).map_err(Problem::internal)?;
    mac.update(b"registration-reference:");
    mac.update(key.as_bytes());
    let digest = mac.finalize().into_bytes();
    let code: String = digest.iter().take(10).map(|b| char::from(ALPHABET[usize::from(b % 32)])).collect();
    Ok(format!("DK-{code}"))
}

fn check(input: Input, reference: String) -> Result<registration::NewRegistration, Problem> {
    let invalid = |field, message| Problem::invalid().with_field(field, message);
    if !input.consent {
        return Err(invalid("consent", "Cần đồng ý để chúng tôi liên hệ."));
    }
    let email = clean_email(&input.email).ok_or_else(|| invalid("email", "Email sai dạng."))?.to_owned();
    let name = input.full_name.trim();
    if name.is_empty() || name.chars().count() > 200 || name.chars().any(char::is_control) {
        return Err(invalid("fullName", "Họ tên từ 1 đến 200 ký tự."));
    }
    let phone = input.phone.trim();
    let shaped = (8..=20).contains(&phone.len()) && phone.chars().all(|c| c.is_ascii_digit() || " +-.()".contains(c));
    if !shaped || phone.chars().filter(char::is_ascii_digit).count() < 8 {
        return Err(invalid("phone", "Số điện thoại từ 8 đến 20 ký tự, ít nhất 8 chữ số."));
    }
    let company = text(input.company.as_deref().unwrap_or_default(), 0, 300, "company", "Tên công ty tối đa 300 ký tự.")?;
    let company = (!company.is_empty()).then(|| company.to_owned());
    let seats = input.seats.unwrap_or(1);
    if !(1..=5000).contains(&seats) || (company.is_none() && seats != 1) {
        return Err(invalid("seats", "Từ 1 đến 5000; nhiều hơn một chỗ cần tên công ty."));
    }
    let note = text(input.note.as_deref().unwrap_or_default(), 0, 2000, "note", "Ghi chú tối đa 2000 ký tự.")?;
    Ok(registration::NewRegistration {
        reference,
        course_slug: text(&input.course_slug, 1, 120, "courseSlug", "Khóa học không hợp lệ.")?.to_owned(),
        class_id: input.class_id,
        full_name: name.to_owned(),
        email,
        phone: phone.to_owned(),
        company,
        seats,
        note: note.to_owned(),
    })
}

pub async fn create(
    State(state): State<AppState>,
    ip: ClientIp,
    headers: HeaderMap,
    body: Result<Json<Input>, JsonRejection>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    limit::take(&state.pool, SUBMIT, &ip.key()).await?;
    let key: Uuid = headers
        .get("idempotency-key")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.parse().ok())
        .ok_or_else(|| Problem::invalid().with_field("Idempotency-Key", "Thiếu hoặc sai dạng."))?;
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let trap = input.website.as_deref().is_some_and(|w| !w.is_empty());
    let new = check(input, reference(&state.config.secret_key, key)?)?;
    // Máy gửi rác điền ô ẩn: trả lời như thật nhưng không ghi gì.
    if !trap {
        limit::take(&state.pool, SUBMIT_EMAIL, &new.email).await?;
        registration::create(&state.pool, &new).await?;
    }
    Ok((StatusCode::CREATED, Json(json!({ "reference": new.reference }))))
}

#[derive(Deserialize)]
pub struct ListParams {
    q: Option<String>,
    status: Option<String>,
    kind: Option<String>,
}

pub async fn list(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Result<Query<ListParams>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let kind = choice(params.kind.as_deref(), &["individual", "company"], "kind")?;
    let filter = registration::Filter {
        term: term(params.q.as_deref())?,
        status: choice(params.status.as_deref(), &["new", "contacted", "enrolled", "declined"], "status")?,
        company: kind.map(|k| k == "company"),
    };
    Ok(page.respond(registration::list(&pool, user, &filter, page.window()).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct UpdateInput {
    version: i32,
    status: String,
    staff_note: String,
}

pub async fn update(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Result<Json<UpdateInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if !["new", "contacted", "declined"].contains(&input.status.as_str()) {
        return Err(Problem::invalid().with_field("status", "Tình trạng không hợp lệ."));
    }
    let note = text(&input.staff_note, 0, 2000, "staffNote", "Ghi chú tối đa 2000 ký tự.")?;
    Ok(Json(registration::update(&pool, user, id, input.version, &input.status, note).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct EnrollInput {
    version: i32,
    class_id: Uuid,
    waiver: Option<String>,
}

pub async fn enroll(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Result<Json<EnrollInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let waiver = class::waiver(input.waiver.as_deref())?;
    Ok(Json(registration::enroll(&pool, user, id, input.version, input.class_id, waiver).await?))
}
