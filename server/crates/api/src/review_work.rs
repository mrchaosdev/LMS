//! Chấm bài nộp và nhận xét chéo.
use std::collections::BTreeMap;

use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
};
use lms_store::{PgPool, peer, review_work};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{
    AppState, Problem,
    assignment::sign_files,
    auth::CurrentUser,
    content,
    ids::Ids,
    input::{choice, term, text},
    paging::Page,
};

type Body<T> = Result<Json<T>, JsonRejection>;
type Answer = Result<Json<Value>, Problem>;
pub type Scores = BTreeMap<String, i32>;

pub(crate) fn scores(given: &Scores) -> Result<Value, Problem> {
    if given.len() > 20 || given.values().any(|v| !(0..=1000).contains(v)) {
        return Err(Problem::invalid().with_field("scores", "Tối đa 20 tiêu chí, điểm từ 0 đến 1000."));
    }
    Ok(json!(given))
}

fn comment<'a>(raw: &'a str, field: &'static str) -> Result<&'a str, Problem> {
    text(raw, 0, 10_000, field, "Nhận xét tối đa 10.000 ký tự.")
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueFilter {
    q: Option<String>,
    state: Option<String>,
    assignment_id: Option<Uuid>,
}

pub async fn list(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    page: Page,
    params: Result<Query<QueueFilter>, QueryRejection>,
) -> Answer {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let state = choice(params.state.as_deref(), &["submitted", "graded", "returned"], "state")?;
    let q = term(params.q.as_deref())?;
    let found = review_work::list(&pool, user, class_id, q, state, params.assignment_id, page.window()).await?;
    Ok(page.respond(found))
}

pub async fn get(State(state): State<AppState>, CurrentUser(user): CurrentUser, Ids(id): Ids<Uuid>) -> Answer {
    let mut view = review_work::detail(&state.pool, user, id).await?;
    sign_files(&state, &mut view)?;
    Ok(Json(view))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct MarkInput {
    scores: Scores,
    comment: String,
}

pub async fn save_mark(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Body<MarkInput>,
) -> Result<StatusCode, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    review_work::save_mark(&pool, user, id, &scores(&input.scores)?, comment(&input.comment, "comment")?).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct GradeInput {
    outcome: String,
    scores: Scores,
    feedback: String,
}

pub async fn grade(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Body<GradeInput>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let give_back = match input.outcome.as_str() {
        "grade" => false,
        "return" => true,
        _ => return Err(Problem::invalid().with_field("outcome", "Chọn chốt điểm hoặc trả lại.")),
    };
    let given = scores(&input.scores)?;
    let feedback = comment(&input.feedback, "feedback")?;
    let mut view = review_work::grade(&state.pool, user, id, give_back, &given, feedback).await?;
    sign_files(&state, &mut view)?;
    Ok(Json(view))
}

pub async fn peer_list(State(pool): State<PgPool>, CurrentUser(user): CurrentUser, page: Page) -> Answer {
    Ok(page.respond(peer::list(&pool, user, page.window()).await?))
}

/// Liên kết tệp không mang tên gốc.
fn sign_anonymous(state: &AppState, view: &mut Value) -> Result<(), Problem> {
    let files = view.get_mut("files").and_then(Value::as_array_mut);
    for file in files.into_iter().flatten().filter_map(Value::as_object_mut) {
        if let Some(Value::String(prefix)) = file.remove("prefix") {
            file.insert("url".into(), content::signed_anonymous(&state.config, &prefix)?.into());
        }
    }
    Ok(())
}

pub async fn peer_get(State(state): State<AppState>, CurrentUser(user): CurrentUser, Ids(id): Ids<Uuid>) -> Answer {
    let mut view = peer::get(&state.pool, user, id).await?;
    sign_anonymous(&state, &mut view)?;
    Ok(Json(view))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct PeerInput {
    scores: Scores,
    comment: String,
    done: bool,
}

pub async fn peer_save(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Body<PeerInput>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let given = scores(&input.scores)?;
    peer::save(&state.pool, user, id, &given, comment(&input.comment, "comment")?, input.done).await?;
    let mut view = peer::get(&state.pool, user, id).await?;
    sign_anonymous(&state, &mut view)?;
    Ok(Json(view))
}
