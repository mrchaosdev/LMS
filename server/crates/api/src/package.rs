//! Xuất bài tự soạn thành gói SCORM 1.2. Gói dựng ra đĩa rồi mới gửi, vì có thể kèm video lớn.
use std::{collections::HashMap, fs::File, io};

use axum::{
    body::Body,
    extract::{Request, State},
    http::{HeaderValue, header},
    response::{IntoResponse, Response},
};
use lms_domain::filetype;
use lms_integrations::storage::Storage;
use lms_scorm::{AssetSource, LessonSource, export};
use lms_store::{PgPool, lesson, version};
use serde_json::Value;
use tower::ServiceExt;
use tower_http::services::ServeFile;
use uuid::Uuid;

use crate::{
    AppState, Problem, asset,
    auth::CurrentUser,
    ids::Ids,
    limit::{self, Rule},
    upload::{self, Upload},
};

const EXPORT: Rule = Rule::per_15_minutes("scorm_export", 30);

pub async fn lesson(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(lesson_id): Ids<Uuid>,
) -> Result<Response, Problem> {
    let version_id = lesson::version_of(&state.pool, lesson_id).await?;
    let drafts = lesson::for_export(&state.pool, user, version_id, Some(lesson_id)).await?;
    let title = drafts.first().map(|d| part(d, "title").to_owned()).unwrap_or_default();
    respond(state, user, title, "bai-hoc", drafts).await
}

pub async fn version(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(version_id): Ids<Uuid>,
) -> Result<Response, Problem> {
    let drafts = lesson::for_export(&state.pool, user, version_id, None).await?;
    let title = course_title(&state.pool, user, version_id).await?;
    respond(state, user, title, "khoa-hoc", drafts).await
}

async fn course_title(pool: &PgPool, user: Uuid, version_id: Uuid) -> Result<String, Problem> {
    let detail = version::get(pool, user, version_id).await?;
    Ok(part(&detail["course"], "title").to_owned())
}

fn part<'a>(value: &'a Value, name: &str) -> &'a str {
    value[name].as_str().unwrap_or_default()
}

fn items<'a>(value: &'a Value, name: &str) -> &'a [Value] {
    value[name].as_array().map_or(&[], Vec::as_slice)
}

/// Dựng gói vào tệp tạm. Hàm chặn.
fn build(state: &AppState, title: &str, drafts: &[Value]) -> Result<Upload, Problem> {
    let mut assets = HashMap::new();
    let mut prefixes = HashMap::new();
    for a in drafts.iter().flat_map(|d| items(d, "assets")) {
        let (id, mime) = (part(a, "id").to_owned(), part(a, "mime").to_owned());
        prefixes.insert(id.clone(), (part(a, "prefix").to_owned(), mime.clone()));
        assets.insert(id, AssetSource { file_name: part(a, "fileName").to_owned(), mime });
    }
    let lessons: Vec<LessonSource> = drafts
        .iter()
        .map(|d| LessonSource {
            title: part(d, "title").to_owned(),
            chapter: part(d, "chapter").to_owned(),
            blocks: items(d, "blocks").to_vec(),
        })
        .collect();
    let storage = asset::storage(&state.config);
    let target = upload::scratch(state).map_err(Problem::internal)?;
    let out = File::create_new(&target.path).map_err(Problem::internal)?;
    export(out, title, &lessons, &assets, |id| open(&storage, &prefixes, id)).map_err(Problem::internal)?;
    Ok(target)
}

fn open(storage: &Storage, prefixes: &HashMap<String, (String, String)>, id: &str) -> io::Result<File> {
    let missing = || io::Error::from(io::ErrorKind::NotFound);
    let (prefix, mime) = prefixes.get(id).ok_or_else(missing)?;
    let extension = filetype::mime_extension(mime).ok_or_else(missing)?;
    File::open(storage.locate(prefix, &format!("file.{extension}")).ok_or_else(missing)?)
}

/// Không có bài tự soạn nào thì 409.
async fn respond(state: AppState, user: Uuid, title: String, name: &str, drafts: Vec<Value>) -> Result<Response, Problem> {
    if drafts.is_empty() {
        return Err(Problem::from(lms_store::StoreError::Conflict));
    }
    limit::take(&state.pool, EXPORT, &user.to_string()).await?;
    let built = tokio::task::spawn_blocking(move || build(&state, &title, &drafts)).await.map_err(Problem::internal)??;
    let Ok(sent) = ServeFile::new(&built.path).oneshot(Request::new(Body::empty())).await;
    // `built` tự xóa khi ra khỏi hàm; tệp đã mở nên vẫn gửi hết.
    let mut response = sent.into_response();
    if !response.status().is_success() {
        return Err(Problem::internal("không mở được gói vừa dựng"));
    }
    let headers = response.headers_mut();
    let disposition = HeaderValue::from_str(&format!("attachment; filename=\"{name}.zip\"")).map_err(Problem::internal)?;
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static("application/zip"));
    headers.insert(header::CONTENT_DISPOSITION, disposition);
    headers.insert(header::X_CONTENT_TYPE_OPTIONS, HeaderValue::from_static("nosniff"));
    headers.remove(header::LAST_MODIFIED);
    Ok(response)
}
