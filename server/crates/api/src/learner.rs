//! Hồ sơ học tập, chứng chỉ sắp hết hạn, khảo sát và tùy chọn hiển thị.
use axum::{
    Json,
    extract::{Query, State, rejection::{JsonRejection, QueryRejection}},
    http::StatusCode,
    response::Response,
};
use lms_store::{PgPool, preferences, survey, transcript};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{Problem, auth::CurrentUser, export, ids::Ids, input::{term, text}, paging::Page};

#[derive(Deserialize)]
pub struct ListParams {
    q: Option<String>,
}

type Params = Result<Query<ListParams>, QueryRejection>;

pub async fn transcript(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    page: Page,
    params: Params,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    Ok(page.respond(transcript::mine(&pool, user, term(params.q.as_deref())?, page.window()).await?))
}

pub async fn user_transcript(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(user_id): Ids<Uuid>,
    page: Page,
    params: Params,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let q = term(params.q.as_deref())?;
    Ok(page.respond(transcript::of_user(&pool, user, user_id, q, page.window()).await?))
}

pub async fn export_transcript(State(pool): State<PgPool>, CurrentUser(user): CurrentUser) -> Result<Response, Problem> {
    let rows = transcript::export(&pool, user).await?;
    let titles = export::titles(&[
        "Khóa học", "Mã lớp", "Lớp", "Doanh nghiệp", "Ngày bắt đầu", "Tình trạng", "Ngày công bố", "Giờ học",
        "Mã chứng chỉ", "Hạn chứng chỉ",
    ]);
    export::table("ho-so-hoc-tap", titles, rows).await
}

pub async fn recertifications(State(pool): State<PgPool>, CurrentUser(user): CurrentUser) -> Result<Json<Value>, Problem> {
    Ok(Json(transcript::recertifications(&pool, user).await?))
}

pub async fn survey_state(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(enrollment_id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    let (open, answered) = survey::state(&pool, user, enrollment_id).await?;
    Ok(Json(json!({ "open": open, "answered": answered })))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SurveyInput {
    content: i32,
    instructor: i32,
    organisation: i32,
    usefulness: i32,
    recommend: i32,
    comment: String,
}

pub async fn answer_survey(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(enrollment_id): Ids<Uuid>,
    body: Result<Json<SurveyInput>, JsonRejection>,
) -> Result<StatusCode, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let scored = |value, min, max, field| {
        if (min..=max).contains(&value) {
            Ok(value)
        } else {
            Err(Problem::invalid().with_field(field, "Điểm ngoài khoảng cho phép."))
        }
    };
    let answer = survey::Answer {
        content: scored(input.content, 1, 5, "content")?,
        instructor: scored(input.instructor, 1, 5, "instructor")?,
        organisation: scored(input.organisation, 1, 5, "organisation")?,
        usefulness: scored(input.usefulness, 1, 5, "usefulness")?,
        recommend: scored(input.recommend, 0, 10, "recommend")?,
        comment: text(&input.comment, 0, 2000, "comment", "Nhận xét tối đa 2000 ký tự.")?.to_owned(),
    };
    survey::answer(&pool, user, enrollment_id, &answer).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn survey_results(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(class_id): Ids<Uuid>,
    page: Page,
) -> Result<Json<Value>, Problem> {
    let mut results = survey::results(&pool, user, class_id, page.window()).await?;
    let Json(comments) = page.respond(results["comments"].take());
    results["comments"] = comments;
    Ok(Json(results))
}

pub async fn preferences(State(pool): State<PgPool>, CurrentUser(user): CurrentUser) -> Result<Json<Value>, Problem> {
    Ok(Json(preferences::get(&pool, user).await?))
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct PreferencesInput {
    theme: String,
    text_size: String,
    easy_font: bool,
    welcomed: bool,
}

pub async fn save_preferences(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    body: Result<Json<PreferencesInput>, JsonRejection>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let invalid = |field| Problem::invalid().with_field(field, "Giá trị không tồn tại.");
    if !["system", "light", "dark"].contains(&input.theme.as_str()) {
        return Err(invalid("theme"));
    }
    if !["normal", "large", "larger"].contains(&input.text_size.as_str()) {
        return Err(invalid("textSize"));
    }
    let view =
        preferences::save(&pool, user, &input.theme, &input.text_size, input.easy_font, input.welcomed).await?;
    Ok(Json(view))
}
