//! HTTP. Handler chỉ làm ba việc: đọc đầu vào, gọi store, đổi kết quả thành JSON.
mod attempt;
mod auth;
mod background;
mod content;
mod exam;
mod ids;
mod origin;
mod problem;
mod scorm;

use std::{path::PathBuf, sync::Arc};

use axum::{Router, extract::{DefaultBodyLimit, FromRef, State}, http::StatusCode, middleware, routing::{get, post, put}};
use lms_store::PgPool;

pub use background::spawn_background;
pub use content::content_router;
pub use problem::Problem;

pub struct AppConfig {
    /// Origin duy nhất được phép gửi lệnh ghi.
    pub app_origin: String,
    pub content_origin: String,
    pub link_key: [u8; 32],
    pub storage_dir: PathBuf,
    pub player_dir: PathBuf,
}

#[derive(Clone)]
pub struct AppState {
    pub pool: PgPool,
    pub config: Arc<AppConfig>,
}

impl FromRef<AppState> for PgPool {
    fn from_ref(state: &AppState) -> Self {
        state.pool.clone()
    }
}

pub fn router(state: AppState) -> Router {
    let api = Router::new()
        .route("/health", get(health))
        .route("/exams/{exam_id}/attempts", post(attempt::start))
        .route("/attempts/{attempt_id}", get(attempt::get))
        .route("/attempts/{attempt_id}/answers/{question_id}", put(exam::save_answer))
        .route("/attempts/{attempt_id}/submit", post(attempt::submit))
        // Gói đọc theo luồng, tự giới hạn 500 MB trong handler.
        .route("/scorm/packages", post(scorm::import).layer(DefaultBodyLimit::disable()))
        .route(
            "/enrollments/{enrollment_id}/lessons/{lesson_id}/scorm",
            get(scorm::launch).put(scorm::save).layer(DefaultBodyLimit::max(512 * 1024)),
        );
    Router::new()
        .nest("/api", api)
        .layer(DefaultBodyLimit::max(256 * 1024))
        .layer(middleware::from_fn_with_state(state.clone(), origin::require_app_origin))
        .with_state(state)
}

async fn health(State(pool): State<PgPool>) -> Result<StatusCode, Problem> {
    match pool.acquire().await {
        Ok(_) => Ok(StatusCode::OK),
        Err(_) => Err(Problem::unavailable()),
    }
}
