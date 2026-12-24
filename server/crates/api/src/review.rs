//! Kiểm chỗ thiếu, so bản, gửi duyệt, duyệt, ngừng dùng và góp ý.
use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
};
use lms_store::{PgPool, comment, compare, review};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{Problem, auth::CurrentUser, ids::Ids, input::text, paging::Page};

type Body<T> = Result<Json<T>, JsonRejection>;
type Answer = Result<Json<Value>, Problem>;

pub async fn check(State(pool): State<PgPool>, CurrentUser(user): CurrentUser, Ids(id): Ids<Uuid>) -> Answer {
    Ok(Json(review::check(&pool, user, id).await?))
}

pub async fn changes(State(pool): State<PgPool>, CurrentUser(user): CurrentUser, Ids(id): Ids<Uuid>) -> Answer {
    Ok(Json(compare::changes(&pool, user, id).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SubmitInput {
    changes: String,
}

pub async fn submit(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Body<SubmitInput>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let changes = text(&input.changes, 1, 2000, "changes", "Ghi điều gì mới, tối đa 2000 ký tự.")?;
    Ok(Json(review::submit(&pool, user, id, changes).await?))
}

pub async fn withdraw(State(pool): State<PgPool>, CurrentUser(user): CurrentUser, Ids(id): Ids<Uuid>) -> Answer {
    Ok(Json(review::withdraw(&pool, user, id).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct DecisionInput {
    decision: String,
    comment: Option<String>,
}

pub async fn decide(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Body<DecisionInput>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let publish = match input.decision.as_str() {
        "publish" => true,
        "return" => false,
        _ => return Err(Problem::invalid().with_field("decision", "Quyết định không tồn tại.")),
    };
    let comment = input.comment.as_deref().map(str::trim).filter(|c| !c.is_empty());
    let comment = comment.map(|c| text(c, 1, 2000, "comment", "Lời nhắn tối đa 2000 ký tự.")).transpose()?;
    if !publish && comment.is_none() {
        return Err(Problem::invalid().with_field("comment", "Trả lại cần ghi lý do."));
    }
    Ok(Json(review::decide(&pool, user, id, publish, comment).await?))
}

pub async fn archive(State(pool): State<PgPool>, CurrentUser(user): CurrentUser, Ids(id): Ids<Uuid>) -> Answer {
    Ok(Json(review::archive(&pool, user, id).await?))
}

#[derive(Deserialize)]
pub struct CommentParams {
    open: Option<bool>,
}

pub async fn comments(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    page: Page,
    params: Result<Query<CommentParams>, QueryRejection>,
) -> Answer {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let open = params.open.unwrap_or_default();
    Ok(page.respond(comment::list(&pool, user, id, open, page.window()).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct CommentInput {
    body: String,
    lesson_id: Option<Uuid>,
}

pub async fn add_comment(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(id): Ids<Uuid>,
    body: Body<CommentInput>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let content = text(&input.body, 1, 2000, "body", "Góp ý từ 1 đến 2000 ký tự.")?;
    let view = comment::add(&pool, user, id, input.lesson_id, content).await?;
    Ok((StatusCode::CREATED, Json(view)))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ResolutionInput {
    resolved: bool,
}

pub async fn resolve_comment(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(comment_id): Ids<Uuid>,
    body: Body<ResolutionInput>,
) -> Answer {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    Ok(Json(comment::resolve(&pool, user, comment_id, input.resolved).await?))
}
