//! HTTP. Handler chỉ làm ba việc: đọc đầu vào, gọi store, đổi kết quả thành JSON.
mod account;
mod admin;
mod attempt;
mod auth;
mod background;
mod catalog;
mod class;
mod console;
mod content;
mod course;
mod crypto;
mod evidence;
mod exam;
mod ids;
mod input;
mod jobs;
mod limit;
mod marking;
mod me;
mod mfa;
mod origin;
mod paging;
mod password;
mod problem;
mod registration;
mod release;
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
    /// Bắt mã 6 số khi đăng nhập. Đang tắt mặc định; phải bật trước khi chạy thật.
    pub require_mfa: bool,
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
        .route("/admin/users/{user_id}/status", put(admin::set_status))
        .route("/admin/users/{user_id}/enrollments", get(admin::user_enrollments))
        .route("/admin/overview", get(console::overview))
        .route("/admin/certificates", get(console::certificates))
        .route("/admin/jobs", get(console::failed_jobs))
        .route("/admin/jobs/{job_id}/retry", post(console::retry_job))
        .route("/admin/audit", get(admin::list_audit))
        .route("/exams/{exam_id}/attempts", post(attempt::start))
        .route("/attempts/{attempt_id}", get(attempt::get))
        .route("/attempts/{attempt_id}/answers/{question_id}", put(exam::save_answer))
        .route("/attempts/{attempt_id}/submit", post(attempt::submit))
        .route("/course-versions", get(class::versions))
        .route("/classes", get(class::list).post(class::create))
        .route("/classes/{class_id}", get(class::detail))
        .route("/classes/{class_id}/learners", get(class::learners))
        .route("/classes/{class_id}/enrollments", post(class::enroll))
        .route(
            "/classes/{class_id}/sessions/{session_id}/attendance",
            get(evidence::attendance).put(evidence::save_attendance),
        )
        .route("/classes/{class_id}/release", get(release::preview).post(release::release))
        .route("/classes/{class_id}/grading", get(marking::queue))
        .route("/attempts/{attempt_id}/grading", get(marking::essays).post(marking::grade))
        .route("/enrollments/{enrollment_id}/evidence", post(evidence::record))
        .route("/enrollments/{enrollment_id}/evidence/{criterion_id}", get(evidence::history))
        .route("/enrollments/{enrollment_id}/exemptions", post(evidence::exempt))
        .route("/enrollments/{enrollment_id}/extension", post(class::extend))
        .route("/certificates/{public_code}", get(release::verify))
        .route("/certificates/{public_code}/qr.svg", get(release::qr))
        .route("/certificates/{public_code}/withdraw", post(release::withdraw))
        .route("/me/enrollments", get(me::list))
        .route("/catalog/courses", get(catalog::courses))
        .route("/catalog/courses/{slug}", get(catalog::course))
        .route("/catalog/fields", get(catalog::fields))
        .route("/catalog/classes", get(catalog::classes))
        .route("/catalog/registrations", post(registration::create))
        .route("/registrations", get(registration::list))
        .route("/registrations/{registration_id}", put(registration::update))
        .route("/registrations/{registration_id}/enroll", post(registration::enroll))
        .route("/admin/courses", get(course::list))
        .route("/admin/courses/{course_id}/listing", get(course::listing).put(course::save))
        .route("/me/enrollments/{enrollment_id}", get(me::detail))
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
