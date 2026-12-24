//! Lớp của học viên đang đăng nhập.
use axum::{
    Json,
    extract::{Query, State, rejection::QueryRejection},
};
use lms_store::{PgPool, me};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{Problem, auth::CurrentUser, ids::Ids, input::choice, paging::Page};

#[derive(Deserialize)]
pub struct ListParams {
    state: Option<String>,
}

pub async fn list(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Result<Query<ListParams>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let state = choice(params.state.as_deref(), &["active", "finished"], "state")?;
    let finished = state.map(|s| s == "finished");
    Ok(page.respond(me::list(&pool, user, finished, page.window()).await?))
}

pub async fn detail(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(enrollment_id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    Ok(Json(me::detail(&pool, user, enrollment_id).await?))
}
