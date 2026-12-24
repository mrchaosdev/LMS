//! Chạy việc nền. Thêm loại mới: thêm vào `KINDS` và một nhánh trong `run`.
use lms_integrations::mail::{self, Mail};
use lms_store::{StoreError, certificate, jobs, password};
use uuid::Uuid;

use crate::{AppState, auth::token_hash, crypto, release::verify_url};

const KINDS: &[&str] = &[jobs::PASSWORD_SETUP, jobs::PASSWORD_RESET, jobs::CERTIFICATE_ISSUED];
const BATCH: usize = 50;

/// Làm các việc đến hạn. Lỗi của một việc chỉ lùi giờ việc đó.
pub async fn run_jobs(state: &AppState) -> Result<(), StoreError> {
    for _ in 0..BATCH {
        let Some(job) = jobs::claim(&state.pool, KINDS).await? else { break };
        match run(state, &job).await {
            Ok(()) => jobs::done(&state.pool, job.id).await?,
            Err(reason) => {
                tracing::warn!(job = job.id, kind = %job.kind, %reason, "việc nền hỏng, sẽ thử lại");
                jobs::failed(&state.pool, job.id, &reason).await?;
            }
        }
    }
    Ok(())
}

/// Chuỗi lỗi vào log và database, không chứa dữ liệu cá nhân.
async fn run(state: &AppState, job: &jobs::Job) -> Result<(), String> {
    match job.kind.as_str() {
        jobs::PASSWORD_SETUP => password_mail(state, job, 7 * 24 * 3600, "Đặt mật khẩu tài khoản", "7 ngày").await,
        jobs::PASSWORD_RESET => password_mail(state, job, 3600, "Đặt lại mật khẩu", "1 giờ").await,
        jobs::CERTIFICATE_ISSUED => certificate_mail(state, job).await,
        _ => Err("loại việc không biết".into()),
    }
}

/// Token sinh lúc gửi, database chỉ giữ băm.
async fn password_mail(
    state: &AppState,
    job: &jobs::Job,
    seconds: i32,
    subject: &'static str,
    lifetime: &str,
) -> Result<(), String> {
    let user: Uuid = job.payload["user_id"]
        .as_str()
        .and_then(|v| v.parse().ok())
        .ok_or("payload thiếu user_id")?;
    let database = |e: StoreError| e.to_string();
    let Some(to) = password::recipient(&state.pool, user).await.map_err(database)? else {
        return Ok(());
    };
    let token = crypto::new_token().map_err(|_| "không sinh được token")?;
    password::add_token(&state.pool, user, &token_hash(&token), seconds).await.map_err(database)?;

    let body = format!(
        "{subject}. Mở liên kết sau, hiệu lực {lifetime}:\n\n{}/dat-mat-khau#token={token}\n\n\
         Nếu bạn không yêu cầu, hãy bỏ qua thư này.",
        state.config.app_origin
    );
    let name = format!("{}-{}", job.id, &token_name(&token));
    deliver(state, name, to, subject, body).await
}

async fn certificate_mail(state: &AppState, job: &jobs::Job) -> Result<(), String> {
    let enrollment: Uuid = job.payload["enrollment_id"]
        .as_str()
        .and_then(|v| v.parse().ok())
        .ok_or("payload thiếu enrollment_id")?;
    let Some(notice) = certificate::notice(&state.pool, enrollment).await.map_err(|e| e.to_string())? else {
        return Ok(());
    };
    let body = format!(
        "Kết quả đã được công bố. Xem chứng nhận của bạn:\n\n{}",
        verify_url(&state.config.app_origin, &notice.public_code)
    );
    // Tên tệp theo mã việc: thử lại ghi đè đúng thư đó.
    deliver(state, format!("{}-certificate", job.id), notice.email, "Chứng nhận của bạn đã được cấp", body).await
}

async fn deliver(state: &AppState, name: String, to: String, subject: &'static str, body: String) -> Result<(), String> {
    let dir = state.config.mail_dir.clone();
    tokio::task::spawn_blocking(move || mail::send(&dir, &name, &Mail { to: &to, subject, body: &body }))
        .await
        .map_err(|_| "tác vụ gửi thư bị dừng".to_string())?
        .map_err(|e| format!("gửi thư: {}", e.kind()))
}

/// Tên tệp không lộ token.
fn token_name(token: &str) -> String {
    crypto::hex(&token_hash(token)[..8])
}
