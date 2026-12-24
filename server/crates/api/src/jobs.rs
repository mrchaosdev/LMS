//! Chạy việc nền. Thêm loại mới: thêm vào `KINDS` và một nhánh trong `run`.
use lms_integrations::mail::{self, Mail};
use lms_store::{
    StoreError, certificate, class_admin, invitation, jobs, password, recertification, registration, request, review,
    review_work, survey,
};
use uuid::Uuid;

use crate::{AppState, auth::token_hash, crypto, release::verify_url};

const KINDS: &[&str] = &[
    jobs::PASSWORD_SETUP,
    jobs::PASSWORD_RESET,
    jobs::CERTIFICATE_ISSUED,
    jobs::REGISTRATION_RECEIVED,
    jobs::SEAT_INVITATION,
    jobs::CLASS_NOTICE,
    jobs::VERSION_REVIEWED,
    jobs::RECERTIFICATION_DUE,
    jobs::SURVEY_REMINDER,
    jobs::SUBMISSION_REVIEWED,
    jobs::REQUEST_HANDLED,
];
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
        jobs::REGISTRATION_RECEIVED => registration_mail(state, job).await,
        jobs::SEAT_INVITATION => invitation_mail(state, job).await,
        jobs::CLASS_NOTICE => class_mail(state, job).await,
        jobs::VERSION_REVIEWED => review_mail(state, job).await,
        jobs::RECERTIFICATION_DUE => recertification_mail(state, job).await,
        jobs::SURVEY_REMINDER => survey_mail(state, job).await,
        jobs::SUBMISSION_REVIEWED => submission_mail(state, job).await,
        jobs::REQUEST_HANDLED => request_mail(state, job).await,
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

async fn registration_mail(state: &AppState, job: &jobs::Job) -> Result<(), String> {
    let id: Uuid = job.payload["registration_id"]
        .as_str()
        .and_then(|v| v.parse().ok())
        .ok_or("payload thiếu registration_id")?;
    let Some(notice) = registration::notice(&state.pool, id).await.map_err(|e| e.to_string())? else {
        return Ok(());
    };
    // Họ tên do người lạ gõ: thoát ký tự HTML. Ghi chú và công ty không đưa vào thư.
    let body = format!(
        "Chào {},\n\nChúng tôi đã nhận đăng ký khóa \"{}\". Mã tham chiếu của bạn: {}.\n\
         Nhân viên sẽ liên hệ để xác nhận lịch và chi phí.\n\nNếu bạn không đăng ký, hãy bỏ qua thư này.",
        one_line(&notice.full_name),
        one_line(&notice.course_title),
        notice.reference
    );
    deliver(state, format!("{}-registration", job.id), notice.email, "Đã nhận đăng ký của bạn", body).await
}

/// Token nằm sau `#` để không vào log truy cập, và chỉ tồn tại trong thư.
async fn invitation_mail(state: &AppState, job: &jobs::Job) -> Result<(), String> {
    let seat: Uuid = job.payload["seat_id"].as_str().and_then(|v| v.parse().ok()).ok_or("payload thiếu seat_id")?;
    let database = |e: StoreError| e.to_string();
    let Some(draft) = invitation::draft(&state.pool, seat).await.map_err(database)? else {
        return Ok(());
    };
    let token = crypto::new_token().map_err(|_| "không sinh được token")?;
    if !invitation::issue(&state.pool, seat, &draft.email, &token_hash(&token)).await.map_err(database)? {
        return Ok(());
    }
    let body = format!(
        "Chào {},\n\n{} mời bạn học lớp \"{}\". Mở liên kết sau để nhận chỗ, hiệu lực tối đa 14 ngày:\n\n\
         {}/loi-moi#token={token}\n\nNếu bạn không biết lời mời này, hãy bỏ qua thư.",
        one_line(&draft.full_name),
        one_line(&draft.organization_name),
        one_line(&draft.class_title),
        state.config.app_origin
    );
    let name = format!("{}-{}", job.id, &token_name(&token));
    deliver(state, name, draft.email, "Lời mời tham gia khóa học", body).await
}

async fn class_mail(state: &AppState, job: &jobs::Job) -> Result<(), String> {
    let field = |name: &str| job.payload[name].as_str().unwrap_or_default();
    let enrollment: Uuid = field("enrollment_id").parse().map_err(|_| "payload thiếu enrollment_id")?;
    let Some(notice) = class_admin::notice(&state.pool, enrollment).await.map_err(|e| e.to_string())? else {
        return Ok(());
    };
    let (subject, what) = match field("event") {
        "session_added" => ("Lớp có buổi học mới", "Có thêm một buổi học"),
        "session_changed" => ("Buổi học đã đổi", "Một buổi học đã đổi thành"),
        "session_cancelled" => ("Buổi học đã hủy", "Đã hủy buổi học"),
        "class_cancelled" => ("Lớp học đã hủy", "Lớp đã hủy, chúng tôi sẽ liên hệ về phương án tiếp theo"),
        _ => return Err("sự kiện lớp không biết".into()),
    };
    let mut when = String::new();
    if !field("startsAt").is_empty() {
        when = format!("\nThời gian: {} đến {} (giờ Việt Nam)", field("startsAt"), field("endsAt"));
        if !field("venue").is_empty() {
            when = format!("{when}\nĐịa điểm: {}", one_line(field("venue")));
        }
    }
    let body = format!(
        "Chào {},\n\n{what}. Lớp: \"{}\".{when}\n\nXem lịch mới nhất tại {}",
        one_line(&notice.full_name),
        one_line(&notice.class_title),
        state.config.app_origin
    );
    deliver(state, format!("{}-class", job.id), notice.email, subject, body).await
}

async fn review_mail(state: &AppState, job: &jobs::Job) -> Result<(), String> {
    let id = |name: &str| job.payload[name].as_str().and_then(|v| v.parse::<Uuid>().ok()).ok_or(format!("payload thiếu {name}"));
    let found = review::notice(&state.pool, id("user_id")?, id("version_id")?).await.map_err(|e| e.to_string())?;
    let Some(notice) = found else { return Ok(()) };
    let (subject, what) = if job.payload["published"].as_bool().unwrap_or_default() {
        ("Phiên bản đã được xuất bản", "đã được duyệt và xuất bản")
    } else {
        ("Phiên bản được trả lại", "được trả lại để sửa")
    };
    let comment = match job.payload["comment"].as_str() {
        Some(comment) => format!("\n\nLời người duyệt:\n{comment}"),
        None => String::new(),
    };
    let body = format!(
        "Chào {},\n\nPhiên bản {} của khóa \"{}\" {what}.{comment}\n\nXem tại {}",
        one_line(&notice.full_name),
        notice.number,
        one_line(&notice.course_title),
        state.config.app_origin
    );
    deliver(state, format!("{}-review", job.id), notice.email, subject, body).await
}

async fn recertification_mail(state: &AppState, job: &jobs::Job) -> Result<(), String> {
    let id: Uuid = job.payload["certificate_id"]
        .as_str()
        .and_then(|v| v.parse().ok())
        .ok_or("payload thiếu certificate_id")?;
    let Some(notice) = recertification::notice(&state.pool, id).await.map_err(|e| e.to_string())? else {
        return Ok(());
    };
    let body = format!(
        "Chào {},\n\nChứng chỉ khóa \"{}\" của bạn hết hạn ngày {}. Hãy đăng ký học lại để không bị gián đoạn.\n\n{}",
        one_line(&notice.full_name),
        one_line(&notice.course_title),
        notice.expires_on,
        verify_url(&state.config.app_origin, &notice.public_code)
    );
    deliver(state, format!("{}-recertification", job.id), notice.email, "Chứng chỉ sắp hết hạn", body).await
}

async fn survey_mail(state: &AppState, job: &jobs::Job) -> Result<(), String> {
    let enrollment: Uuid = job.payload["enrollment_id"]
        .as_str()
        .and_then(|v| v.parse().ok())
        .ok_or("payload thiếu enrollment_id")?;
    let Some(notice) = survey::notice(&state.pool, enrollment).await.map_err(|e| e.to_string())? else {
        return Ok(());
    };
    let body = format!(
        "Chào {},\n\nBạn góp ý giúp chúng tôi về lớp \"{}\" nhé. Câu trả lời ẩn danh, mất khoảng hai phút.\n\n{}",
        one_line(&notice.full_name),
        one_line(&notice.class_title),
        state.config.app_origin
    );
    deliver(state, format!("{}-survey", job.id), notice.email, "Mời bạn trả lời khảo sát", body).await
}

/// Thư chỉ báo có kết quả; điểm và lời phê xem trong hệ thống.
async fn submission_mail(state: &AppState, job: &jobs::Job) -> Result<(), String> {
    let id: Uuid = job.payload["submission_id"]
        .as_str()
        .and_then(|v| v.parse().ok())
        .ok_or("payload thiếu submission_id")?;
    let Some((email, full_name, title, returned)) =
        review_work::notice(&state.pool, id).await.map_err(|e| e.to_string())?
    else {
        return Ok(());
    };
    let (subject, what) = if returned {
        ("Bài nộp được trả lại", "được trả lại để làm lại")
    } else {
        ("Bài nộp đã được chấm", "đã được chấm")
    };
    let body = format!(
        "Chào {},\n\nBài \"{}\" của bạn {what}. Xem điểm và nhận xét tại {}",
        one_line(&full_name),
        one_line(&title),
        state.config.app_origin
    );
    deliver(state, format!("{}-submission", job.id), email, subject, body).await
}

async fn request_mail(state: &AppState, job: &jobs::Job) -> Result<(), String> {
    let id: Uuid = job.payload["request_id"]
        .as_str()
        .and_then(|v| v.parse().ok())
        .ok_or("payload thiếu request_id")?;
    let Some((email, full_name, class_title, accepted)) =
        request::notice(&state.pool, id).await.map_err(|e| e.to_string())?
    else {
        return Ok(());
    };
    let what = if accepted { "được chấp nhận" } else { "bị từ chối" };
    let body = format!(
        "Chào {},\n\nYêu cầu của bạn ở lớp \"{}\" đã {what}. Xem trả lời tại {}",
        one_line(&full_name),
        one_line(&class_title),
        state.config.app_origin
    );
    deliver(state, format!("{}-request", job.id), email, "Yêu cầu của bạn đã được xử lý", body).await
}

fn one_line(value: &str) -> String {
    value.split(|c: char| c.is_control()).collect::<Vec<_>>().join(" ")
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
