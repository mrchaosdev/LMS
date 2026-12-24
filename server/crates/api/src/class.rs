//! Lớp, học viên của lớp, ghi danh và gia hạn.
use std::collections::BTreeMap;

use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
    response::Response,
};
use lms_domain::account::clean_email;
use lms_store::{PgPool, class, enrollment};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{
    Problem,
    auth::CurrentUser,
    export,
    ids::Ids,
    input::{choice, date, reason, term, text},
    paging::Page,
};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListParams {
    q: Option<String>,
    status: Option<String>,
    kind: Option<String>,
    state: Option<String>,
    version_id: Option<String>,
    course_id: Option<String>,
}

type Params = Result<Query<ListParams>, QueryRejection>;

pub async fn versions(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Params,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let listing = class::published_versions(&pool, user, term(params.q.as_deref())?, page.window()).await?;
    Ok(page.respond(listing))
}

pub async fn list(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Params,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let filter = class::Filter {
        term: term(params.q.as_deref())?,
        status: choice(params.status.as_deref(), &["upcoming", "running", "ended"], "status")?,
        kind: choice(params.kind.as_deref(), &["scheduled", "self_paced"], "kind")?,
        version_id: optional_id(params.version_id.as_deref(), "versionId")?,
        course_id: optional_id(params.course_id.as_deref(), "courseId")?,
    };
    Ok(page.respond(class::list(&pool, user, &filter, page.window()).await?))
}

/// Bộ lọc theo mã; rỗng là không lọc.
fn optional_id(raw: Option<&str>, field: &'static str) -> Result<Option<Uuid>, Problem> {
    raw.filter(|v| !v.is_empty())
        .map(|v| v.parse().map_err(|_| Problem::invalid().with_field(field, "Mã sai dạng.")))
        .transpose()
}

pub async fn detail(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    Ok(Json(class::detail(&pool, user, class_id).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct SessionInput {
    #[serde(with = "time::serde::rfc3339")]
    starts_at: OffsetDateTime,
    #[serde(with = "time::serde::rfc3339")]
    ends_at: OffsetDateTime,
    venue: Option<String>,
    join_url: Option<String>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ClassInput {
    version_id: Uuid,
    code: String,
    title: String,
    kind: String,
    access_days: Option<i32>,
    capacity: i32,
    starts_on: String,
    ends_on: String,
    instructor_emails: Vec<String>,
    sessions: Vec<SessionInput>,
}

pub(crate) fn session(input: SessionInput) -> Result<class::NewSession, Problem> {
    let invalid = |message| Problem::invalid().with_field("sessions", message);
    if input.ends_at <= input.starts_at {
        return Err(invalid("Giờ kết thúc phải sau giờ bắt đầu."));
    }
    let optional = |value: Option<String>, max, message| match value.as_deref().map(str::trim) {
        None | Some("") => Ok(None),
        Some(v) => text(v, 1, max, "sessions", message).map(|v| Some(v.to_owned())),
    };
    let venue = optional(input.venue, 300, "Địa điểm tối đa 300 ký tự.")?;
    let join_url = optional(input.join_url, 500, "Đường dẫn tối đa 500 ký tự.")?;
    let secure = |url: &String| url.len() > 8 && url.starts_with("https://") && !url.contains(char::is_whitespace);
    if join_url.as_ref().is_some_and(|u| !secure(u)) {
        return Err(invalid("Đường dẫn phải bắt đầu bằng https."));
    }
    Ok(class::NewSession { starts_at: input.starts_at, ends_at: input.ends_at, venue, join_url })
}

fn new_class(input: ClassInput) -> Result<class::NewClass, Problem> {
    let invalid = |field, message| Problem::invalid().with_field(field, message);
    let self_paced = match input.kind.as_str() {
        "scheduled" => false,
        "self_paced" => true,
        _ => return Err(invalid("kind", "Loại lớp không tồn tại.")),
    };
    if self_paced != input.access_days.is_some() || input.access_days.is_some_and(|d| !(1..=1095).contains(&d)) {
        return Err(invalid("accessDays", "Lớp tự học cần số ngày từ 1 đến 1095; lớp theo lịch để trống."));
    }
    if !(1..=1000).contains(&input.capacity) {
        return Err(invalid("capacity", "Sĩ số từ 1 đến 1000."));
    }
    let starts_on = date(&input.starts_on, "startsOn")?;
    let ends_on = date(&input.ends_on, "endsOn")?;
    if ends_on < starts_on {
        return Err(invalid("endsOn", "Ngày kết thúc phải từ ngày bắt đầu trở đi."));
    }
    if input.sessions.len() > 60 || (self_paced && !input.sessions.is_empty()) {
        return Err(invalid("sessions", "Tối đa 60 buổi; lớp tự học không có buổi."));
    }
    let emails: Option<Vec<String>> =
        input.instructor_emails.iter().map(|e| clean_email(e).map(str::to_lowercase)).collect();
    let mut instructor_emails = emails
        .filter(|e| e.len() <= 10)
        .ok_or_else(|| invalid("instructorEmails", "Tối đa 10 email đúng dạng."))?;
    instructor_emails.sort_unstable();
    instructor_emails.dedup();
    Ok(class::NewClass {
        version_id: input.version_id,
        code: text(&input.code, 1, 50, "code", "Mã lớp từ 1 đến 50 ký tự.")?.to_owned(),
        title: text(&input.title, 1, 200, "title", "Tên lớp từ 1 đến 200 ký tự.")?.to_owned(),
        self_paced,
        access_days: input.access_days,
        capacity: input.capacity,
        starts_on,
        ends_on,
        instructor_emails,
        sessions: input.sessions.into_iter().map(session).collect::<Result<_, _>>()?,
    })
}

pub async fn create(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    body: Result<Json<ClassInput>, JsonRejection>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let view = class::create(&pool, user, &new_class(input)?).await?;
    Ok((StatusCode::CREATED, Json(view)))
}

const LEARNER_STATES: &[&str] = &["ready", "held", "released", "withdrawn"];

pub async fn export_learners(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    params: Params,
) -> Result<Response, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let state = choice(params.state.as_deref(), LEARNER_STATES, "state")?;
    let q = term(params.q.as_deref())?;
    let (criteria, rows) = enrollment::export_learners(&pool, user, class_id, q, state).await?;
    let mut titles = export::titles(&["Họ tên", "Email", "Tổ chức", "Trạng thái", "Mã chứng chỉ", "Hạn học"]);
    titles.extend(criteria);
    export::table("hoc-vien", titles, rows).await
}

pub async fn learners(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    page: Page,
    params: Params,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let state = choice(params.state.as_deref(), LEARNER_STATES, "state")?;
    let q = term(params.q.as_deref())?;
    Ok(page.respond(enrollment::learners(&pool, user, class_id, q, state, page.window()).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct LearnerInput {
    email: String,
    full_name: String,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct EnrollInput {
    learners: Vec<LearnerInput>,
    waiver: Option<String>,
}

/// Lý do cho vào học khi chưa đạt khóa tiên quyết.
pub(crate) fn waiver(raw: Option<&str>) -> Result<Option<&str>, Problem> {
    raw.map(|v| text(v, 10, 2000, "waiver", "Lý do từ 10 đến 2000 ký tự.")).transpose()
}

/// `EnrollResult`.
pub(crate) fn enroll_result(result: enrollment::Enrolled) -> Value {
    let blocked: Vec<Value> =
        result.blocked.into_iter().map(|(email, missing)| json!({ "email": email, "missing": missing })).collect();
    json!({ "added": result.added, "already": result.already, "blocked": blocked })
}

pub async fn enroll(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    body: Result<Json<EnrollInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let invalid = |message| Problem::invalid().with_field("learners", message);
    if input.learners.is_empty() || input.learners.len() > 200 {
        return Err(invalid("Từ 1 đến 200 học viên mỗi lần."));
    }
    // Trùng email trong một lần gửi chỉ tính một người; thứ tự cố định để hai lần gửi không khóa chéo nhau.
    let mut unique = BTreeMap::new();
    for learner in &input.learners {
        let email = clean_email(&learner.email).ok_or_else(|| invalid("Có email sai dạng."))?;
        let name = learner.full_name.trim();
        if name.is_empty() || name.chars().count() > 200 || name.chars().any(char::is_control) {
            return Err(invalid("Họ tên từ 1 đến 200 ký tự."));
        }
        unique.entry(email.to_lowercase()).or_insert_with(|| enrollment::NewLearner {
            email: email.to_owned(),
            full_name: name.to_owned(),
        });
    }
    let learners: Vec<_> = unique.into_values().collect();
    let waiver = waiver(input.waiver.as_deref())?;
    let result = enrollment::enroll(&pool, user, class_id, &learners, waiver).await?;
    Ok(Json(enroll_result(result)))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ExtendInput {
    #[serde(with = "time::serde::rfc3339")]
    expires_at: OffsetDateTime,
    reason: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Extended {
    #[serde(with = "time::serde::rfc3339")]
    expires_at: OffsetDateTime,
}

pub async fn extend(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(enrollment_id): Ids<Uuid>,
    body: Result<Json<ExtendInput>, JsonRejection>,
) -> Result<Json<Extended>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let expires_at = enrollment::extend(&pool, user, enrollment_id, input.expires_at, reason(&input.reason)?).await?;
    Ok(Json(Extended { expires_at }))
}
