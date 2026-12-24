use std::{fs::File, io::BufReader, path::PathBuf};

use axum::{Json, body::Body, extract::{State, rejection::JsonRejection}, http::StatusCode};
use http_body_util::BodyExt;
use lms_integrations::storage::Storage;
use lms_scorm::{Limits, Rejection, Unpacker};
use lms_store::{PgPool, scorm};
use percent_encoding::{AsciiSet, NON_ALPHANUMERIC, utf8_percent_encode};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::{AppState, Problem, auth::CurrentUser, content, ids::Ids};

const SEGMENT: &AsciiSet = &NON_ALPHANUMERIC.remove(b'-').remove(b'_').remove(b'.').remove(b'~');

#[derive(Serialize)]
pub struct Imported {
    id: Uuid,
    title: String,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ScormState {
    sequence: i64,
    lesson_status: String,
    lesson_location: String,
    suspend_data: String,
    #[serde(default)]
    practice_score: Option<f64>,
    total_seconds: i32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchInfo {
    launch_url: String,
    content_origin: String,
    state: Option<ScormState>,
}

#[derive(Serialize)]
pub struct Saved {
    accepted: bool,
    sequence: i64,
}

/// Tệp tải lên tạm thời, tự xóa khi xong hoặc khi lỗi.
struct Upload {
    path: PathBuf,
    sha256: [u8; 32],
}

impl Drop for Upload {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

pub async fn import(State(state): State<AppState>, CurrentUser(user): CurrentUser, body: Body) -> Result<(StatusCode, Json<Imported>), Problem> {
    if !scorm::can_import(&state.pool, user).await? {
        return Err(Problem::forbidden());
    }
    let upload = receive(&state, body).await?;
    if let Some(p) = scorm::package_by_hash(&state.pool, &upload.sha256).await? {
        return Ok((StatusCode::OK, Json(Imported { id: p.id, title: p.title })));
    }
    let storage = Storage::new(&state.config.storage_dir);
    let prefix = Uuid::new_v4().simple().to_string();
    let (sha256, package) = {
        let (storage, prefix) = (storage.clone(), prefix.clone());
        tokio::task::spawn_blocking(move || unpack(&storage, &prefix, upload)).await.map_err(Problem::internal)??
    };
    let href: Vec<String> = package.launch_href.split('/').map(|s| utf8_percent_encode(s, SEGMENT).to_string()).collect();
    let new = scorm::NewPackage {
        sha256: &sha256,
        title: &package.title,
        storage_prefix: &prefix,
        launch_href: &format!("{}{}", href.join("/"), package.launch_suffix),
        unpacked_bytes: i64::try_from(package.unpacked_bytes).map_err(Problem::internal)?,
    };
    let added = scorm::add_package(&state.pool, user, &new).await;
    if let Ok(Some(p)) = added {
        return Ok((StatusCode::CREATED, Json(Imported { id: p.id, title: p.title })));
    }
    // Không ghi được, hoặc lần nhập song song đã xong trước: bỏ bản vừa giải nén.
    tokio::task::spawn_blocking(move || storage.remove(&prefix)).await.map_err(Problem::internal)?.map_err(Problem::internal)?;
    added?;
    let p = scorm::package_by_hash(&state.pool, &sha256).await?.ok_or(lms_store::StoreError::NotFound)?;
    Ok((StatusCode::OK, Json(Imported { id: p.id, title: p.title })))
}

/// Ghi thân yêu cầu ra tệp tạm, dừng ngay khi quá giới hạn, vừa ghi vừa tính SHA-256.
async fn receive(state: &AppState, mut body: Body) -> Result<Upload, Problem> {
    use tokio::io::AsyncWriteExt;
    let dir = state.config.storage_dir.join("_upload");
    tokio::fs::create_dir_all(&dir).await.map_err(Problem::internal)?;
    let mut upload = Upload { path: dir.join(Uuid::new_v4().simple().to_string()), sha256: [0; 32] };
    let mut file = tokio::fs::File::create_new(&upload.path).await.map_err(Problem::internal)?;
    let (mut hash, mut size, limit) = (Sha256::new(), 0u64, Limits::default().max_packed_bytes);
    while let Some(frame) = body.frame().await {
        let Ok(chunk) = frame.map_err(|_| Problem::invalid())?.into_data() else { continue };
        size += chunk.len() as u64;
        if size > limit {
            return Err(Problem::package_rejected(Rejection::PackedTooLarge.message()));
        }
        hash.update(&chunk);
        file.write_all(&chunk).await.map_err(Problem::internal)?;
    }
    file.flush().await.map_err(Problem::internal)?;
    upload.sha256 = hash.finalize().into();
    Ok(upload)
}

/// Kiểm trọn gói rồi mới ghi vào kho. Lỗi giữa chừng thì dọn sạch.
fn unpack(storage: &Storage, prefix: &str, upload: Upload) -> Result<([u8; 32], lms_scorm::Package), Problem> {
    let reject = |r: Rejection| Problem::package_rejected(r.message());
    let mut file = BufReader::new(File::open(&upload.path).map_err(Problem::internal)?);
    let package = lms_scorm::inspect(&mut file, &Limits::default()).map_err(reject)?;
    let mut unpacker = Unpacker::new(file).map_err(reject)?;
    let written = package.files.iter().try_for_each(|entry| {
        let mut content = unpacker.open(entry).map_err(reject)?;
        storage.put(prefix, &entry.path, &mut content).map_err(Problem::internal)
    });
    if let Err(problem) = written {
        if let Err(e) = storage.remove(prefix) {
            tracing::error!(error = %e, "không dọn được gói dở");
        }
        return Err(problem);
    }
    Ok((upload.sha256, package))
}

pub async fn launch(
    State(state): State<AppState>,
    CurrentUser(user): CurrentUser,
    Ids((enrollment_id, lesson_id)): Ids<(Uuid, Uuid)>,
) -> Result<Json<LaunchInfo>, Problem> {
    let (launch, saved) = scorm::launch(&state.pool, user, enrollment_id, lesson_id).await?;
    let base = content::signed_base(&state.config, &launch.storage_prefix)?;
    Ok(Json(LaunchInfo {
        launch_url: format!("{base}{}", launch.launch_href),
        content_origin: state.config.content_origin.clone(),
        state: saved.map(|s| ScormState {
            sequence: s.sequence,
            lesson_status: s.lesson_status,
            lesson_location: s.lesson_location,
            suspend_data: s.suspend_data,
            practice_score: s.practice_score,
            total_seconds: s.total_seconds,
        }),
    }))
}

pub async fn save(
    State(pool): State<PgPool>,
    CurrentUser(user): CurrentUser,
    Ids((enrollment_id, lesson_id)): Ids<(Uuid, Uuid)>,
    body: Result<Json<ScormState>, JsonRejection>,
) -> Result<Json<Saved>, Problem> {
    let Json(s) = body.map_err(|_| Problem::invalid())?;
    let known = ["passed", "completed", "failed", "incomplete", "browsed", "not attempted"].contains(&s.lesson_status.as_str());
    let text_ok = |v: &str, max: usize| v.chars().count() <= max && !v.contains('\0');
    if s.sequence < 1
        || s.total_seconds < 0
        || !known
        || !text_ok(&s.lesson_location, 1000)
        || !text_ok(&s.suspend_data, 65_536)
        || s.practice_score.is_some_and(|p| !(0.0..=100.0).contains(&p))
    {
        return Err(Problem::invalid());
    }
    let state = scorm::State {
        sequence: s.sequence,
        lesson_status: s.lesson_status,
        lesson_location: s.lesson_location,
        suspend_data: s.suspend_data,
        practice_score: s.practice_score,
        total_seconds: s.total_seconds,
    };
    let (accepted, sequence) = scorm::save(&pool, user, enrollment_id, lesson_id, &state).await?;
    Ok(Json(Saved { accepted, sequence }))
}
