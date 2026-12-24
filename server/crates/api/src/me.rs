//! Lớp của học viên đang đăng nhập.
use axum::{Json, extract::State};
use lms_store::{PgPool, me};
use serde_json::Value;
use uuid::Uuid;

use crate::{Problem, auth::CurrentUser, ids::Ids};

pub async fn list(State(pool): State<PgPool>, CurrentUser(user): CurrentUser) -> Result<Json<Vec<Value>>, Problem> {
    Ok(Json(me::list(&pool, user).await?))
}

pub async fn detail(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(enrollment_id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    Ok(Json(me::detail(&pool, user, enrollment_id).await?))
}
