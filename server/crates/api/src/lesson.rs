//! Bài trong bản nháp. Liên kết xem thử và liên kết tệp được ký ở đây.
use axum::{
    Json,
    extract::{State, rejection::JsonRejection},
    http::StatusCode,
};
use lms_domain::blocks;
use lms_store::{PgPool, lesson};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{AppState, Problem, auth::CurrentUser, content, ids::Ids, input::text};

type Body<T> = Result<Json<T>, JsonRejection>;

fn part<'a>(value: &'a Value, name: &str) -> &'a str {
    value[name].as_str().unwrap_or_default()
}

/// Đổi tiền tố kho thành liên kết ký, không để tiền tố ra ngoài dưới dạng trường riêng.
fn signed(state: &AppState, mut draft: Value) -> Result<Json<Value>, Problem> {
    if let Some(scorm) = draft.get_mut("scorm").filter(|s| !s.is_null()) {
        let base = content::signed_base(&state.config, part(scorm, "prefix"))?;
        let preview = format!("{base}{}", part(scorm, "launchHref"));
        *scorm = json!({ "packageId": scorm["packageId"], "title": scorm["title"], "previewUrl": preview });
    }
    for asset in draft.get_mut("assets").and_then(Value::as_array_mut).into_iter().flatten() {
        let url = content::signed_file(&state.config, part(asset, "prefix"), part(asset, "fileName"))?;
        if let Some(fields) = asset.as_object_mut() {
            fields.remove("prefix");
            fields.insert("url".into(), url.into());
        }
    }
    Ok(Json(draft))
}

fn title(raw: &str) -> Result<&str, Problem> {
    text(raw, 1, 200, "title", "Tên bài từ 1 đến 200 ký tự.")
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct AddInput {
    chapter: String,
    title: String,
    scorm_package_id: Option<Uuid>,
}

pub async fn add(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(version_id): Ids<Uuid>,
    body: Body<AddInput>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    let chapter = text(&input.chapter, 1, 200, "chapter", "Tên chương từ 1 đến 200 ký tự.")?;
    let draft =
        lesson::add(&state.pool, user, version_id, chapter, title(&input.title)?, input.scorm_package_id).await?;
    Ok((StatusCode::CREATED, signed(&state, draft)?))
}

pub async fn get(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(lesson_id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    let draft = lesson::get(&state.pool, user, lesson_id).await?;
    signed(&state, draft)
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields, rename_all = "camelCase")]
pub struct LessonInput {
    row_version: i32,
    title: String,
    required: bool,
    #[serde(deserialize_with = "Option::deserialize")]
    minutes: Option<i32>,
    blocks: Option<Vec<Value>>,
    scorm_package_id: Option<Uuid>,
}

pub async fn save(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(lesson_id): Ids<Uuid>,
    body: Body<LessonInput>,
) -> Result<Json<Value>, Problem> {
    let Json(input) = body.map_err(|_| Problem::invalid())?;
    if input.minutes.is_some_and(|m| !(1..=600).contains(&m)) {
        return Err(Problem::invalid().with_field("minutes", "Thời lượng từ 1 đến 600 phút."));
    }
    let assets = blocks::check(input.blocks.as_deref().unwrap_or_default())
        .map_err(|e| Problem::invalid().with_key(e.key, e.message))?;
    let new = lesson::Save {
        row_version: input.row_version,
        title: title(&input.title)?.to_owned(),
        required: input.required,
        minutes: input.minutes,
        blocks: input.blocks,
        assets,
        package: input.scorm_package_id,
    };
    let draft = lesson::save(&state.pool, user, lesson_id, &new).await?;
    signed(&state, draft)
}

pub async fn remove(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(lesson_id): Ids<Uuid>,
) -> Result<StatusCode, Problem> {
    lesson::delete(&pool, user, lesson_id).await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn copy(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(lesson_id): Ids<Uuid>,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let draft = lesson::copy(&state.pool, user, lesson_id).await?;
    Ok((StatusCode::CREATED, signed(&state, draft)?))
}
