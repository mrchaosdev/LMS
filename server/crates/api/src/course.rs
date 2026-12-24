//! Khóa học và thông tin danh mục, cho quản trị và chủ khóa.
use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
};
use lms_store::{PgPool, course};
use serde::Deserialize;
use serde_json::Value;
use uuid::Uuid;

use crate::{
    Problem,
    auth::CurrentUser,
    catalog::{FIELDS, LEVELS},
    ids::Ids,
    input::{choice, is_slug, term, text},
    paging::Page,
};

#[derive(Deserialize)]
pub struct ListParams {
    q: Option<String>,
    field: Option<String>,
    listed: Option<String>,
}

pub async fn list(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Result<Query<ListParams>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let listed = choice(params.listed.as_deref(), &["true", "false"], "listed")?;
    let filter = course::Filter {
        term: term(params.q.as_deref())?,
        field: choice(params.field.as_deref(), &FIELDS, "field")?,
        listed: listed.map(|v| v == "true"),
    };
    Ok(page.respond(course::list(&pool, user, &filter, page.window()).await?))
}

pub async fn listing(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(course_id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    Ok(Json(course::listing(&pool, user, course_id).await?))
}

/// Thân `ListingInput` của hợp đồng.
#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct ListingInput {
    version: i32,
    listed: bool,
    title: String,
    slug: String,
    field: String,
    level: String,
    summary: String,
    outcomes: Vec<String>,
    audience: Vec<String>,
    prerequisites: Vec<String>,
    #[serde(deserialize_with = "Option::deserialize")]
    hours: Option<i32>,
    #[serde(deserialize_with = "Option::deserialize")]
    price_vnd: Option<i64>,
    #[serde(deserialize_with = "Option::deserialize")]
    validity_months: Option<i32>,
}

fn lines(values: &[String], max: usize, field: &'static str, message: &'static str) -> Result<Vec<String>, Problem> {
    if values.len() > max {
        return Err(Problem::invalid().with_field(field, message));
    }
    values.iter().map(|v| text(v, 1, 200, field, message).map(str::to_owned)).collect()
}

fn check(input: ListingInput) -> Result<course::Listing, Problem> {
    let invalid = |field, message| Problem::invalid().with_field(field, message);
    if !is_slug(&input.slug) {
        return Err(invalid("slug", "Chỉ chữ thường không dấu, số và gạch ngang."));
    }
    if !FIELDS.contains(&input.field.as_str()) {
        return Err(invalid("field", "Lĩnh vực không tồn tại."));
    }
    if !LEVELS.contains(&input.level.as_str()) {
        return Err(invalid("level", "Cấp độ không tồn tại."));
    }
    if input.hours.is_some_and(|h| !(1..=1000).contains(&h)) {
        return Err(invalid("hours", "Số giờ từ 1 đến 1000."));
    }
    if input.price_vnd.is_some_and(|p| p < 0) {
        return Err(invalid("priceVnd", "Giá không được âm."));
    }
    if input.validity_months.is_some_and(|m| !(1..=120).contains(&m)) {
        return Err(invalid("validityMonths", "Hiệu lực từ 1 đến 120 tháng."));
    }
    let title = text(&input.title, 1, 200, "title", "Tên khóa từ 1 đến 200 ký tự.")?.to_owned();
    let summary = text(&input.summary, 0, 400, "summary", "Tóm tắt tối đa 400 ký tự.")?.to_owned();
    let outcomes = lines(&input.outcomes, 12, "outcomes", "Tối đa 12 dòng, mỗi dòng 1 đến 200 ký tự.")?;
    let audience = lines(&input.audience, 8, "audience", "Tối đa 8 dòng, mỗi dòng 1 đến 200 ký tự.")?;
    let prerequisites = lines(&input.prerequisites, 8, "prerequisites", "Tối đa 8 dòng, mỗi dòng 1 đến 200 ký tự.")?;
    if input.listed {
        // Báo mọi trường còn thiếu trong một lần.
        let missing = [
            (input.hours.is_none(), "hours", "Cần số giờ học để đưa lên danh mục."),
            (summary.is_empty(), "summary", "Cần tóm tắt để đưa lên danh mục."),
            (outcomes.len() < 3, "outcomes", "Cần ít nhất 3 kết quả đạt được."),
        ];
        let mut problem = None;
        for (_, field, message) in missing.into_iter().filter(|m| m.0) {
            problem = Some(problem.unwrap_or_else(Problem::invalid).with_field(field, message));
        }
        if let Some(problem) = problem {
            return Err(problem);
        }
    }
    Ok(course::Listing {
        version: input.version,
        listed: input.listed,
        title,
        slug: input.slug,
        field: input.field,
        level: input.level,
        summary,
        outcomes,
        audience,
        prerequisites,
        hours: input.hours,
        price_vnd: input.price_vnd,
        validity_months: input.validity_months,
    })
}

pub async fn save(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(course_id): Ids<Uuid>,
    body: Result<Json<ListingInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    Ok(Json(course::save(&pool, user, course_id, &check(input)?).await?))
}
