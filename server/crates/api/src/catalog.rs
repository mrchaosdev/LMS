//! Danh mục công khai, không cần đăng nhập; giới hạn tần suất theo địa chỉ.
use axum::{
    Json,
    extract::{Query, State, rejection::QueryRejection},
};
use lms_store::{StoreError, catalog};
use serde::Deserialize;
use serde_json::Value;

use crate::{
    AppState, Problem,
    ids::Ids,
    input::{choice, date, is_slug, term},
    limit::{self, ClientIp, Rule},
    paging::Page,
};

/// Một lần xem trang gọi vài đường dẫn, nhiều người có thể chung một địa chỉ.
const BROWSE: Rule = Rule::per_minute("catalog", 300);

pub const FIELDS: [&str; 7] = ["quality", "environment", "safety", "energy", "infosec", "food", "automotive"];
pub const LEVELS: [&str; 3] = ["foundation", "practitioner", "lead"];

#[derive(Deserialize)]
pub struct Params {
    q: Option<String>,
    field: Option<String>,
    level: Option<String>,
    mode: Option<String>,
    sort: Option<String>,
    month: Option<String>,
}

pub async fn courses(
    State(state): State<AppState>,
    ip: ClientIp,
    page: Page,
    params: Result<Query<Params>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    limit::take(&state.pool, BROWSE, &ip.key()).await?;
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let filter = catalog::CourseFilter {
        term: term(params.q.as_deref())?,
        field: choice(params.field.as_deref(), &FIELDS, "field")?,
        level: choice(params.level.as_deref(), &LEVELS, "level")?,
        mode: choice(params.mode.as_deref(), &["scheduled", "self_paced"], "mode")?,
        sort: choice(params.sort.as_deref(), &["popular", "soonest", "newest", "price"], "sort")?.unwrap_or("popular"),
    };
    Ok(page.respond(catalog::courses(&state.pool, &filter, page.window()).await?))
}

pub async fn fields(State(state): State<AppState>, ip: ClientIp) -> Result<Json<Value>, Problem> {
    limit::take(&state.pool, BROWSE, &ip.key()).await?;
    Ok(Json(catalog::fields(&state.pool).await?))
}

pub async fn course(
    State(state): State<AppState>,
    ip: ClientIp,
    Ids(slug): Ids<String>,
) -> Result<Json<Value>, Problem> {
    limit::take(&state.pool, BROWSE, &ip.key()).await?;
    if !is_slug(&slug) {
        return Err(StoreError::NotFound.into());
    }
    Ok(Json(catalog::course(&state.pool, &slug).await?))
}

pub async fn classes(
    State(state): State<AppState>,
    ip: ClientIp,
    page: Page,
    params: Result<Query<Params>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    limit::take(&state.pool, BROWSE, &ip.key()).await?;
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let month = params.month.as_deref().filter(|m| !m.is_empty());
    let month = month.map(|m| date(&format!("{m}-01"), "month")).transpose()?;
    let field = choice(params.field.as_deref(), &FIELDS, "field")?;
    let q = term(params.q.as_deref())?;
    Ok(page.respond(catalog::classes(&state.pool, q, field, month, page.window()).await?))
}
