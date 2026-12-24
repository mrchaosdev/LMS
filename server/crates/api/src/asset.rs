//! Kho tệp của khóa: nhận tệp theo luồng, nhận loại bằng chữ ký, liệt kê và ẩn.
use std::{fs::File, io::{self, Read}, path::Path};

use axum::{
    Json,
    body::Body,
    extract::{Query, State, rejection::QueryRejection},
    http::StatusCode,
};
use lms_domain::filetype::{self, Kind};
use lms_integrations::storage::Storage;
use lms_store::{PgPool, asset};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{
    AppConfig, AppState, Problem,
    auth::CurrentUser,
    content,
    ids::Ids,
    input::{choice, term},
    paging::Page,
    upload::{self, Upload},
};

const KINDS: [&str; 4] = ["image", "video", "document", "captions"];
const MB: u64 = 1024 * 1024;
/// Đủ để đọc `[Content_Types].xml` của một tệp văn phòng.
const TYPES_MAX: u64 = MB;

/// Kho riêng của tệp khóa học, tách khỏi gói SCORM.
pub(crate) fn storage(config: &AppConfig) -> Storage {
    Storage::new(config.storage_dir.join("assets"))
}

/// Đổi `prefix` thành `url` đã ký.
pub(crate) fn sign(config: &AppConfig, asset: &mut Value) -> Result<(), Problem> {
    let Some(fields) = asset.as_object_mut() else { return Ok(()) };
    let Some(Value::String(prefix)) = fields.remove("prefix") else { return Ok(()) };
    fields.insert("url".into(), content::signed_asset(config, &prefix)?.into());
    Ok(())
}

pub(crate) fn sign_all(config: &AppConfig, assets: Option<&mut Value>) -> Result<(), Problem> {
    assets.and_then(Value::as_array_mut).into_iter().flatten().try_for_each(|a| sign(config, a))
}

/// Xóa tệp trên đĩa. Hỏng thì chỉ ghi log: dữ liệu đã xong.
pub(crate) async fn discard(config: &AppConfig, prefixes: Vec<String>) {
    let storage = storage(config);
    let removed = tokio::task::spawn_blocking(move || prefixes.iter().try_for_each(|p| storage.remove(p))).await;
    if !matches!(removed, Ok(Ok(()))) {
        tracing::error!("không xóa được tệp thừa trong kho");
    }
}

/// Tệp văn phòng là zip có `[Content_Types].xml` khai đúng phần chính.
fn office(path: &Path) -> Option<Kind> {
    let mut archive = zip::ZipArchive::new(File::open(path).ok()?).ok()?;
    let mut types = String::new();
    archive.by_name("[Content_Types].xml").ok()?.take(TYPES_MAX).read_to_string(&mut types).ok()?;
    [
        ("wordprocessingml.document.main+xml", filetype::DOCX),
        ("spreadsheetml.sheet.main+xml", filetype::XLSX),
        ("presentationml.presentation.main+xml", filetype::PPTX),
    ]
    .into_iter()
    .find(|(part, _)| types.contains(part))
    .map(|(_, kind)| kind)
}

/// Loại thật của tệp; `None` khi không khớp loại người gửi khai.
pub(crate) fn sniff(path: &Path, kind: &str) -> io::Result<Option<Kind>> {
    // Phụ đề tối đa 1 MB nên đọc trọn; loại khác chỉ cần đầu tệp.
    let wanted = if kind == "captions" { MB } else { 512 };
    let mut head = Vec::new();
    File::open(path)?.take(wanted).read_to_end(&mut head)?;
    Ok(match kind {
        "image" => filetype::image(&head),
        "video" => filetype::video(&head),
        "captions" => filetype::captions(&head),
        _ if head.starts_with(b"%PDF-") => Some(filetype::PDF),
        _ if head.starts_with(b"PK\x03\x04") => office(path),
        _ => None,
    })
}

#[derive(Deserialize)]
pub struct UploadParams {
    kind: String,
    name: String,
}

/// Đặt tệp vào kho rồi ghi database; không ghi được hoặc trùng thì xóa tệp vừa đặt.
async fn keep(
    pool: PgPool,
    storage: Storage,
    user: Uuid,
    course_id: Uuid,
    received: Upload,
    new: asset::NewAsset,
    extension: &'static str,
) -> Result<(Value, bool), Problem> {
    let target = storage.locate(&new.prefix, &format!("file.{extension}")).ok_or_else(|| Problem::internal("tiền tố sai"))?;
    let parent = target.parent().ok_or_else(|| Problem::internal("tiền tố sai"))?;
    tokio::fs::create_dir_all(parent).await.map_err(Problem::internal)?;
    let moved = tokio::fs::rename(&received.path, &target).await;
    let added = match moved {
        Ok(()) => asset::add(&pool, user, course_id, &new).await.map_err(Problem::from),
        Err(e) => Err(Problem::internal(e)),
    };
    if !matches!(added, Ok((_, true))) {
        storage.remove(&new.prefix).map_err(Problem::internal)?;
    }
    added
}

pub async fn upload(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(course_id): Ids<Uuid>,
    params: Result<Query<UploadParams>, QueryRejection>,
    body: Body,
) -> Result<(StatusCode, Json<Value>), Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let kind = KINDS
        .into_iter()
        .find(|k| *k == params.kind)
        .ok_or_else(|| Problem::invalid().with_field("kind", "Loại tệp không tồn tại."))?;
    let name = params.name.trim();
    if name.is_empty() || name.chars().count() > 200 || name.chars().any(char::is_control) {
        return Err(Problem::invalid().with_field("name", "Tên tệp từ 1 đến 200 ký tự."));
    }
    // Quyền kiểm trước khi đọc thân.
    asset::require_manage(&state.pool, user, course_id).await?;
    let limit = match kind {
        "image" => 10 * MB,
        "video" => 1024 * MB,
        "document" => 50 * MB,
        _ => MB,
    };
    let received = upload::receive(&state, body, limit, Problem::file_rejected("Tệp quá lớn.")).await?;
    let path = received.path.clone();
    let found = tokio::task::spawn_blocking(move || sniff(&path, kind))
        .await
        .map_err(Problem::internal)?
        .map_err(Problem::internal)?;
    let (mime, extension) = found.ok_or_else(|| Problem::file_rejected("Nội dung tệp không đúng loại đã chọn."))?;
    let new = asset::NewAsset {
        kind,
        file_name: name.to_owned(),
        mime,
        bytes: i64::try_from(received.bytes).map_err(Problem::internal)?,
        sha256: received.sha256,
        prefix: Uuid::new_v4().simple().to_string(),
    };
    // Tác vụ riêng: trình duyệt ngắt lúc này thì việc ghi vẫn chạy hết, không để tệp mồ côi.
    let task = tokio::spawn(keep(state.pool.clone(), storage(&state.config), user, course_id, received, new, extension));
    let (mut saved, created) = task.await.map_err(Problem::internal)??;
    sign(&state.config, &mut saved)?;
    Ok((if created { StatusCode::CREATED } else { StatusCode::OK }, Json(saved)))
}

#[derive(Deserialize)]
pub struct ListParams {
    q: Option<String>,
    kind: Option<String>,
}

pub async fn list(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids(course_id): Ids<Uuid>,
    page: Page,
    params: Result<Query<ListParams>, QueryRejection>,
) -> Result<Json<Value>, Problem> {
    let Query(params) = params.map_err(|_| Problem::invalid())?;
    let kind = choice(params.kind.as_deref(), &KINDS, "kind")?;
    let q = term(params.q.as_deref())?;
    let mut listing = asset::list(&state.pool, user, course_id, q, kind, page.window()).await?;
    sign_all(&state.config, listing.get_mut("items"))?;
    Ok(page.respond(listing))
}

pub async fn remove(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids(asset_id): Ids<Uuid>,
) -> Result<Json<Value>, Problem> {
    Ok(Json(json!({ "usedIn": asset::remove(&pool, user, asset_id).await? })))
}
