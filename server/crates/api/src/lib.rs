//! HTTP. Handler chỉ làm ba việc: đọc đầu vào, gọi store, đổi kết quả thành JSON.
mod account;
mod admin;
mod asset;
mod assignment;
mod attempt;
mod auth;
mod authoring;
mod background;
mod catalog;
mod class;
mod class_admin;
mod console;
mod content;
mod course;
mod crypto;
mod evidence;
mod exam;
mod export;
mod ids;
mod import;
mod input;
mod invitation;
mod jobs;
mod learner;
mod learning;
mod lesson;
mod limit;
mod marking;
mod me;
mod mfa;
mod order;
mod organization;
mod origin;
mod package;
mod paging;
mod password;
mod path;
mod problem;
mod question;
mod question_import;
mod registration;
mod release;
mod request;
mod review;
mod review_work;
mod scorm;
mod seat;
mod template;
mod totp;
mod upload;
mod video;
mod waitlist;

use std::{path::PathBuf, sync::Arc};

use axum::{Router, extract::{DefaultBodyLimit, FromRef, State}, http::StatusCode, middleware, routing::{delete, get, post, put}};
use lms_store::PgPool;

pub use background::{enqueue_reminders, spawn_background};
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
        .route("/classes/{class_id}", get(class::detail).put(class_admin::update))
        .route("/classes/{class_id}/sessions", post(class_admin::add_session))
        .route(
            "/classes/{class_id}/sessions/{session_id}",
            put(class_admin::update_session).delete(class_admin::cancel_session),
        )
        .route("/classes/{class_id}/cancel", post(class_admin::cancel))
        .route("/classes/{class_id}/learners.xlsx", get(class::export_learners))
        .route("/enrollments/{enrollment_id}/withdrawal", post(class_admin::withdraw))
        .route("/enrollments/{enrollment_id}/transfer", post(class_admin::transfer))
        .route("/auth/password", put(password::change))
        .route("/me/profile", put(account::update_profile))
        .route("/admin/users.xlsx", get(admin::export_users))
        .route("/admin/users/{user_id}/profile", put(admin::update_profile))
        .route("/admin/audit.xlsx", get(admin::export_audit))
        .route("/admin/certificates.xlsx", get(console::export_certificates))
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
        .route("/orders", get(order::list).post(order::create))
        .route("/orders/{order_id}", get(order::detail).put(order::update))
        .route("/orders/{order_id}/status", put(order::set_status))
        .route("/orders/{order_id}/report.xlsx", get(order::report))
        // Tới 5000 người một lần.
        .route("/orders/{order_id}/seats", get(seat::list).post(seat::assign).layer(DefaultBodyLimit::max(2 * 1024 * 1024)))
        .route(
            "/orders/{order_id}/import-preview",
            post(seat::preview_import).layer(DefaultBodyLimit::max(import::MAX_BYTES)),
        )
        .route("/seats/{seat_id}/assignee", put(seat::replace).delete(seat::release))
        .route("/seats/{seat_id}/invitation", post(seat::resend))
        .route("/invitations/lookup", post(invitation::lookup))
        .route("/invitations/accept", post(invitation::accept))
        .route("/organizations", get(organization::list).post(organization::create))
        .route("/organizations/{organization_id}", get(organization::detail).put(organization::update))
        .route("/organizations/{organization_id}/representatives", put(organization::set_representatives))
        .route("/admin/courses", get(course::list))
        .route("/admin/courses/{course_id}/listing", get(course::listing).put(course::save))
        .route("/me/enrollments/{enrollment_id}", get(me::detail))
        // Tệp đọc theo luồng, tự giới hạn theo loại trong handler.
        .route("/courses/{course_id}/assets", get(asset::list).post(asset::upload).layer(DefaultBodyLimit::disable()))
        .route("/assets/{asset_id}", delete(asset::remove))
        .route("/courses/{course_id}/questions", get(question::list).post(question::create))
        .route("/questions/{question_id}", put(question::save))
        .route("/questions/{question_id}/retired", put(question::retire))
        .route("/course-versions/{version_id}/exams", post(question::add_exam))
        .route("/exams/{exam_id}", get(question::get_exam).put(question::save_exam).delete(question::delete_exam))
        .route("/enrollments/{enrollment_id}/lessons/{lesson_id}", get(learning::open))
        .route("/enrollments/{enrollment_id}/lessons/{lesson_id}/position", put(learning::position))
        .route("/enrollments/{enrollment_id}/lessons/{lesson_id}/answers", post(learning::answer))
        .route("/enrollments/{enrollment_id}/lessons/{lesson_id}/completion", post(learning::complete))
        .route("/courses", post(authoring::create_course))
        .route("/courses/{course_id}", get(authoring::workspace))
        .route("/courses/{course_id}/requirements", put(path::save_requirements))
        .route("/course-options", get(path::search_courses))
        .route("/paths", get(path::list).post(path::create))
        .route("/paths/{path_id}", get(path::get).put(path::save))
        .route("/paths/{path_id}/retired", put(path::retire))
        .route("/paths/{path_id}/learners", get(path::learners).post(path::assign))
        .route("/paths/{path_id}/learners/{user_id}", delete(path::unassign))
        .route("/me/paths", get(path::mine))
        .route("/classes/{class_id}/waitlist", get(waitlist::list).post(waitlist::add))
        .route("/waitlist/{waitlist_id}", delete(waitlist::remove))
        .route("/classes/{class_id}/waitlist/enrollment", post(waitlist::enroll))
        .route("/me/transcript", get(learner::transcript))
        .route("/me/transcript.xlsx", get(learner::export_transcript))
        .route("/admin/users/{user_id}/transcript", get(learner::user_transcript))
        .route("/me/recertifications", get(learner::recertifications))
        .route("/certificates/{public_code}/reissue", post(release::reissue))
        .route("/enrollments/{enrollment_id}/survey", get(learner::survey_state).post(learner::answer_survey))
        .route("/classes/{class_id}/survey", get(learner::survey_results))
        .route("/me/preferences", get(learner::preferences).put(learner::save_preferences))
        .route("/import-templates/{template}", get(template::get))
        .route("/enrollments/{enrollment_id}/lessons/{lesson_id}/videos/{block_id}", put(video::save_progress))
        .route("/enrollments/{enrollment_id}/lessons/{lesson_id}/notes", get(video::lesson_notes).post(video::add_note))
        .route("/notes/{note_id}", put(video::save_note).delete(video::delete_note))
        .route("/me/notes", get(video::my_notes))
        .route("/course-versions/{version_id}/assignments", post(assignment::add))
        .route("/assignments/{assignment_id}", get(assignment::get).put(assignment::save).delete(assignment::delete))
        .route("/enrollments/{enrollment_id}/assignments/{assignment_id}", get(assignment::mine))
        .route("/enrollments/{enrollment_id}/assignments/{assignment_id}/submissions", post(assignment::start))
        .route("/submissions/{submission_id}", get(review_work::get).put(assignment::save_body))
        // Tệp đọc theo luồng, tự giới hạn theo loại trong handler.
        .route("/submissions/{submission_id}/files", post(assignment::add_file).layer(DefaultBodyLimit::disable()))
        .route("/submission-files/{file_id}", delete(assignment::remove_file))
        .route("/submissions/{submission_id}/submission", post(assignment::submit))
        .route("/classes/{class_id}/submissions", get(review_work::list))
        .route("/submissions/{submission_id}/mark", put(review_work::save_mark))
        .route("/submissions/{submission_id}/grade", post(review_work::grade))
        .route("/me/peer-reviews", get(review_work::peer_list))
        .route("/submissions/{submission_id}/peer-review", get(review_work::peer_get).put(review_work::peer_save))
        .route("/enrollments/{enrollment_id}/requests", post(request::create))
        .route("/me/requests", get(request::mine))
        .route("/requests", get(request::list))
        .route("/requests/{request_id}", get(request::get).delete(request::cancel))
        .route("/requests/{request_id}/decision", post(request::decide))
        .route(
            "/enrollments/{enrollment_id}/accommodation",
            put(request::save_accommodation).delete(request::remove_accommodation),
        )
        .route(
            "/courses/{course_id}/questions/import-preview",
            post(question_import::preview).layer(DefaultBodyLimit::max(import::MAX_BYTES)),
        )
        // Tới 500 câu một lần.
        .route(
            "/courses/{course_id}/questions/import",
            post(question_import::import_all).layer(DefaultBodyLimit::max(8 * 1024 * 1024)),
        )
        .route("/courses/{course_id}/owner", put(authoring::set_owner))
        .route("/courses/{course_id}/draft", post(authoring::create_draft))
        .route("/course-reviews", get(authoring::reviews))
        .route("/course-versions/{version_id}", get(authoring::version).delete(authoring::delete_draft))
        .route("/course-versions/{version_id}/outline", put(authoring::save_outline))
        .route("/course-versions/{version_id}/criteria", put(authoring::save_criteria))
        .route("/course-versions/{version_id}/lessons", post(lesson::add))
        // Cả bài tối đa 1 MB, chừa thêm cho phần còn lại của thân.
        .route(
            "/lessons/{lesson_id}",
            get(lesson::get).put(lesson::save).delete(lesson::remove).layer(DefaultBodyLimit::max(1536 * 1024)),
        )
        .route("/lessons/{lesson_id}/copy", post(lesson::copy))
        .route("/lessons/{lesson_id}/scorm.zip", get(package::lesson))
        .route("/course-versions/{version_id}/scorm.zip", get(package::version))
        .route("/course-versions/{version_id}/check", get(review::check))
        .route("/course-versions/{version_id}/changes", get(review::changes))
        .route("/course-versions/{version_id}/submission", post(review::submit))
        .route("/course-versions/{version_id}/submission", delete(review::withdraw))
        .route("/course-versions/{version_id}/review", post(review::decide))
        .route("/course-versions/{version_id}/archive", post(review::archive))
        .route("/course-versions/{version_id}/comments", get(review::comments).post(review::add_comment))
        .route("/review-comments/{comment_id}/resolution", put(review::resolve_comment))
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
