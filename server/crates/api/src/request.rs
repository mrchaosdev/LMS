//! Yêu cầu của học viên, phúc khảo và giờ thêm.
use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
};
use lms_store::{PgPool, accommodation, decide, request, request_review};
use serde::Deserialize;
use serde_json::Value;
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use uuid::Uuid;

use crate::{
    AppState, Problem,
    assignment::sign_files,
    auth::CurrentUser,
    ids::Ids,
    input::{choice, full_name, reason, term, text},
    paging::Page,
    review_work::{Scores, scores},
};

type Body<T> = Result<Json<T>, JsonRejection>;
type Answer = Result<Json<Value>, Problem>;

const KINDS: [&str; 6] = ["exam", "assignment", "criterion", "extension", "makeup", "certificate_name"];
const STATES: [&str; 4] = ["open", "accepted", "rejected", "cancelled"];

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct RequestInput {
    kind: String,
    target_id: Option<Uuid>,
    reason: String,
    wanted_name: Option<String>,
}

pub async fn create(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(enrollment): Ids<Uuid>,
    body: Body<RequestInput>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let invalid = |field, message| Problem::invalid().with_field(field, message);
    let kind = KINDS.into_iter().find(|k| *k == input.kind).ok_or_else(|| invalid("kind", "Loại yêu cầu không tồn tại."))?;
    let targetless = ["extension", "certificate_name"].contains(&kind);
    if input.target_id.is_some() == targetless {
        return Err(invalid("targetId", "Đối tượng không khớp loại yêu cầu."));
    }
    if input.wanted_name.is_some() != (kind == "certificate_name") {
        return Err(invalid("wantedName", "Chỉ yêu cầu sửa tên mới có, và bắt buộc."));
    }
    let wanted = input.wanted_name.as_deref().map(full_name).transpose()?;
    let new = request::NewRequest { kind, target: input.target_id, reason: reason(&input.reason)?, wanted };
    Ok((StatusCode::CREATED, Json(request::create(&pool, user, enrollment, &new).await?)))
}

pub async fn mine(State(pool): State<PgPool>, CurrentUser(user): CurrentUser, page: Page) -> Answer {
    Ok(page.respond(request::list_mine(&pool, user, page.window()).await?))
}

pub async fn cancel(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
) -> Result<StatusCode, Problem> {
    request::cancel(&pool, user, id).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueFilter {
    q: Option<String>,
    state: Option<String>,
    kind: Option<String>,
    class_id: Option<Uuid>,
}

pub async fn list(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Result<Query<QueueFilter>, QueryRejection>,
) -> Answer {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let filter = request_review::Filter {
        term: term(params.q.as_deref())?,
        state: choice(params.state.as_deref(), &STATES, "state")?,
        kind: choice(params.kind.as_deref(), &KINDS, "kind")?,
        class_id: params.class_id,
    };
    Ok(page.respond(request_review::list(&pool, user, &filter, page.window()).await?))
}

fn signed(state: &AppState, mut view: Value) -> Answer {
    if let Some(submission) = view.get_mut("submission") {
        sign_files(state, submission)?;
    }
    Ok(Json(view))
}

pub async fn get(State(state): State<AppState>, CurrentUser(user): CurrentUser, Ids(id): Ids<Uuid>) -> Answer {
    let view = request_review::detail(&state.pool, user, id).await?;
    signed(&state, view)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct Grade {
    question_id: Uuid,
    points: i32,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct DecisionInput {
    accept: bool,
    response: String,
    #[serde(default)]
    grades: Vec<Grade>,
    scores: Option<Scores>,
    expires_at: Option<String>,
}

pub async fn decide(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Body<DecisionInput>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let invalid = |field, message| Problem::invalid().with_field(field, message);
    let mut grades: Vec<(Uuid, i32)> = Vec::with_capacity(input.grades.len());
    for grade in &input.grades {
        if input.grades.len() > 300 || !(0..=100).contains(&grade.points) || grades.iter().any(|g| g.0 == grade.question_id) {
            return Err(invalid("grades", "Mỗi câu một lần, điểm từ 0 đến 100, tối đa 300 câu."));
        }
        grades.push((grade.question_id, grade.points));
    }
    let given = input.scores.as_ref().map(scores).transpose()?;
    let expires_at = input
        .expires_at
        .as_deref()
        .map(|raw| OffsetDateTime::parse(raw, &Rfc3339).map_err(|_| invalid("expiresAt", "Thời điểm sai dạng.")))
        .transpose()?;
    let decision = decide::Decision {
        accept: input.accept,
        response: text(&input.response, 0, 2000, "response", "Trả lời tối đa 2000 ký tự.")?,
        grades: &grades,
        scores: given.as_ref(),
        expires_at,
    };
    let view = decide::decide(&state.pool, user, id, &decision).await?;
    signed(&state, view)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct AccommodationInput {
    extra_percent: i32,
    reason: String,
}

pub async fn save_accommodation(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(enrollment): Ids<Uuid>,
    body: Body<AccommodationInput>,
) -> Result<StatusCode, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if !(1..=100).contains(&input.extra_percent) {
        return Err(Problem::invalid().with_field("extraPercent", "Thêm giờ từ 1 đến 100 phần trăm."));
    }
    accommodation::save(&pool, user, enrollment, input.extra_percent, reason(&input.reason)?).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn remove_accommodation(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(enrollment): Ids<Uuid>,
) -> Result<StatusCode, Problem> {
    accommodation::remove(&pool, user, enrollment).await?;
    Ok(StatusCode::NO_CONTENT)
}
