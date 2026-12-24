//! Ghi thân yêu cầu ra tệp tạm trong kho, vừa ghi vừa đếm và tính SHA-256.
use std::path::PathBuf;

use axum::body::Body;
use http_body_util::BodyExt;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::{AppState, Problem};

/// Tệp tải lên tạm thời, tự xóa khi xong, khi lỗi, và khi yêu cầu bị ngắt giữa chừng.
pub struct Upload {
    pub path: PathBuf,
    pub sha256: [u8; 32],
    pub bytes: u64,
}

impl Drop for Upload {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

/// Tệp tạm trống, dùng để dựng gói xuất. Hàm chặn.
pub fn scratch(state: &AppState) -> std::io::Result<Upload> {
    let dir = state.config.storage_dir.join("_upload");
    std::fs::create_dir_all(&dir)?;
    Ok(Upload { path: dir.join(Uuid::new_v4().simple().to_string()), sha256: [0; 32], bytes: 0 })
}

/// Dừng ngay khi quá `limit` byte, trả `too_large`.
pub async fn receive(state: &AppState, mut body: Body, limit: u64, too_large: Problem) -> Result<Upload, Problem> {
    use tokio::io::AsyncWriteExt;
    let dir = state.config.storage_dir.join("_upload");
    tokio::fs::create_dir_all(&dir).await.map_err(Problem::internal)?;
    let mut upload = Upload { path: dir.join(Uuid::new_v4().simple().to_string()), sha256: [0; 32], bytes: 0 };
    let mut file = tokio::fs::File::create_new(&upload.path).await.map_err(Problem::internal)?;
    let mut hash = Sha256::new();
    while let Some(frame) = body.frame().await {
        let Ok(chunk) = frame.map_err(|_| Problem::invalid())?.into_data() else { continue };
        upload.bytes += chunk.len() as u64;
        if upload.bytes > limit {
            return Err(too_large);
        }
        hash.update(&chunk);
        file.write_all(&chunk).await.map_err(Problem::internal)?;
    }
    file.flush().await.map_err(Problem::internal)?;
    upload.sha256 = hash.finalize().into();
    Ok(upload)
}
