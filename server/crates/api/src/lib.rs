//! HTTP. Handler chỉ làm ba việc: đọc đầu vào, gọi store, đổi kết quả thành JSON.
mod account;
mod admin;
mod attempt;
mod auth;
mod background;
mod content;
mod crypto;
mod cursor;
mod exam;
mod ids;
mod jobs;
mod limit;
mod mfa;
mod origin;
mod password;
mod problem;
mod scorm;
mod totp;

use std::{path::PathBuf, sync::Arc};

use axum::{Router, extract::{DefaultBodyLimit, FromRef, State}, http::StatusCode, middleware, routing::{get, post, put}};
use lms_store::PgPool;

pub use background::spawn_background;
pub use content::content_router;
pub use jobs::run_jobs;
pub use problem::Problem;
pub use totp::code as totp_code;

pub struct AppConfig {
    /// Origin duy nhất được phép gửi lệnh ghi.
    pub app_origin: String,
    pub content_origin: String,
    pub link_key: [u8; 32],
    pub storage_dir: PathBuf,
    pub player_dir: PathBuf,
    /// Khóa AES-256 mã hóa khóa TOTP trong database.
    pub secret_key: [u8; 32],
    pub mail_dir: PathBuf,
    /// Chỉ bật khi đứng sau proxy của mình: khi đó đọc `X-Forwarded-For`.
    pub trust_proxy: bool,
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
        .route("/auth/login", post(account::login))
        .route("/auth/me", get(account::me))
        .route("/auth/logout", post(account::logout))
        .route("/auth/mfa", post(mfa::verify))
        .route("/auth/mfa/setup", post(mfa::setup))
        .route("/auth/mfa/confirm", post(mfa::confirm))
        .route("/auth/password/forgot", post(password::forgot))
        .route("/auth/password/reset", post(password::reset))
        .route("/admin/users", get(admin::list_users).post(admin::create_user))
        .route("/admin/users/{user_id}/roles", put(admin::set_roles))
        .route("/admin/users/{user_id}/mfa-reset", post(admin::reset_mfa))
        .route("/admin/audit", get(admin::list_audit))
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
