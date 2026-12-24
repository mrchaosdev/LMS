//! Đăng nhập, xác thực hai lớp, mật khẩu và quyền. Trường hợp quản trị ở `access/`.
mod support;

#[path = "access/admin.rs"]
mod admin;
#[path = "access/class.rs"]
mod class;
#[path = "access/ownership.rs"]
mod ownership;
#[path = "access/superadmin.rs"]
mod superadmin;

use argon2::{Argon2, password_hash::PasswordHasher};
use axum::http::{Method, StatusCode, header};
use lms_domain::base32;
use serde_json::{Value, json};
use support::{ORIGIN, TestApp, TestUser};
use time::OffsetDateTime;
use uuid::Uuid;

pub const PASSWORD: &str = "mật-khẩu-thử-rất-dài";

pub async fn set_password(app: &TestApp, user: Uuid) -> String {
    let hash = Argon2::default().hash_password(PASSWORD.as_bytes()).expect("băm").to_string();
    sqlx::query_scalar("update users set password_hash = $2 where id = $1 returning email")
        .bind(user)
        .bind(hash)
        .fetch_one(&app.pool)
        .await
        .expect("đặt mật khẩu")
}

pub async fn grant(app: &TestApp, user: Uuid, role: &str) {
    sqlx::query("insert into memberships (user_id, role) values ($1, $2::role_kind)")
        .bind(user)
        .bind(role)
        .execute(&app.pool)
        .await
        .expect("cấp vai trò");
}

/// Gọi không cần phiên sẵn; trả cookie mới nếu có.
pub async fn call(app: &TestApp, path: &str, cookie: Option<&str>, body: Option<Value>) -> (StatusCode, Option<String>, Value) {
    let (status, headers, value) = app.send_raw(Method::POST, path, cookie, Some(ORIGIN), body).await;
    let set = headers.get(header::SET_COOKIE).and_then(|v| v.to_str().ok());
    let cookie = set.and_then(|v| v.split(';').next()).map(str::to_owned);
    (status, cookie, value)
}

pub async fn login(app: &TestApp, email: &str, password: &str) -> (StatusCode, Option<String>, Value) {
    call(app, "/api/auth/login", None, Some(json!({ "email": email, "password": password }))).await
}

async fn get(app: &TestApp, cookie: &str, path: &str) -> (StatusCode, Value) {
    app.send(Method::GET, path, Some(cookie), None, None).await
}

fn code(secret: &[u8], offset: i64) -> String {
    let step = OffsetDateTime::now_utc().unix_timestamp() / 30 + offset;
    lms_api::totp_code(secret, step).expect("mã TOTP")
}

#[tokio::test]
async fn login_sets_a_hardened_cookie_and_stores_only_the_hash() {
    let app = TestApp::new().await;
    let user = app.user().await;
    let email = set_password(&app, user.id).await;
    let body = json!({ "email": email.to_uppercase(), "password": PASSWORD });
    let (status, headers, me) = app.send_raw(Method::POST, "/api/auth/login", None, Some(ORIGIN), Some(body)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(me["next"], "done");
    assert_eq!(me["email"], email.as_str());
    let cookie = headers[header::SET_COOKIE].to_str().expect("cookie");
    for part in ["__Host-lms=", "Path=/", "Secure", "HttpOnly", "SameSite=Lax"] {
        assert!(cookie.contains(part), "{part}");
    }
    let token = cookie.split(['=', ';']).nth(1).expect("token");
    assert_eq!(token.len(), 64);
    let raw: bool = sqlx::query_scalar("select exists (select 1 from sessions where token_hash = convert_to($1, 'UTF8'))")
        .bind(token)
        .fetch_one(&app.pool)
        .await
        .expect("đọc phiên");
    assert!(!raw);
    let (status, _) = get(&app, &format!("__Host-lms={token}"), "/api/auth/me").await;
    assert_eq!(status, StatusCode::OK);
}

#[tokio::test]
async fn wrong_unknown_and_disabled_look_the_same() {
    let app = TestApp::new().await;
    let user = app.user().await;
    let email = set_password(&app, user.id).await;
    let (status, cookie, wrong) = login(&app, &email, "sai-mật-khẩu-dài").await;
    assert_eq!((status, cookie), (StatusCode::UNAUTHORIZED, None));
    assert_eq!(wrong["code"], "bad_credentials");
    let (_, _, unknown) = login(&app, "khong-co@example.test", PASSWORD).await;
    assert_eq!(unknown, wrong);
    sqlx::query("update users set disabled_at = now() where id = $1")
        .bind(user.id)
        .execute(&app.pool)
        .await
        .expect("khóa tài khoản");
    let (status, _, disabled) = login(&app, &email, PASSWORD).await;
    assert_eq!((status, disabled), (StatusCode::UNAUTHORIZED, wrong));
    assert_eq!(app.get(&user, "/api/auth/me").await.0, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn ten_failures_lock_the_email_for_the_window() {
    let app = TestApp::new().await;
    let user = app.user().await;
    let email = set_password(&app, user.id).await;
    // Đăng nhập đúng không tính vào giới hạn.
    assert_eq!(login(&app, &email, PASSWORD).await.0, StatusCode::OK);
    for _ in 0..10 {
        assert_eq!(login(&app, &email, "sai").await.0, StatusCode::UNAUTHORIZED);
    }
    let (status, _, problem) = login(&app, &email, PASSWORD).await;
    assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    assert_eq!(problem["code"], "rate_limited");
    sqlx::query("update rate_limits set window_start = now() - interval '16 minutes'")
        .execute(&app.pool)
        .await
        .expect("lùi cửa sổ");
    assert_eq!(login(&app, &email, PASSWORD).await.0, StatusCode::OK);
}

#[tokio::test]
async fn write_without_origin_is_refused() {
    let app = TestApp::new().await;
    let body = json!({ "email": "a@example.test", "password": PASSWORD });
    let (status, _) = app.send(Method::POST, "/api/auth/login", None, None, Some(body)).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn privileged_user_must_enrol_then_use_each_code_once() {
    let app = TestApp::new().await;
    let user = app.user().await;
    grant(&app, user.id, "admin").await;
    let email = set_password(&app, user.id).await;

    let (_, cookie, me) = login(&app, &email, PASSWORD).await;
    let first = cookie.expect("cookie");
    assert_eq!(me["next"], "mfa_setup");
    let (status, problem) = get(&app, &first, "/api/admin/users").await;
    assert_eq!((status, problem["code"].as_str()), (StatusCode::UNAUTHORIZED, Some("mfa_required")));

    let (status, _, setup) = call(&app, "/api/auth/mfa/setup", Some(&first), None).await;
    assert_eq!(status, StatusCode::OK);
    assert!(setup["qrSvg"].as_str().is_some_and(|q| q.starts_with("data:image/svg+xml,")));
    assert!(setup["otpauthUrl"].as_str().is_some_and(|u| u.starts_with("otpauth://totp/")));
    let secret = base32::decode(setup["secret"].as_str().expect("khóa")).expect("base32");

    let used = code(&secret, 0);
    let (status, cookie, me) = call(&app, "/api/auth/mfa/confirm", Some(&first), Some(json!({ "code": used }))).await;
    assert_eq!((status, me["next"].as_str()), (StatusCode::OK, Some("done")));
    let confirmed = cookie.expect("token mới");
    assert_ne!(confirmed, first);
    assert_eq!(get(&app, &first, "/api/auth/me").await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(get(&app, &confirmed, "/api/admin/users").await.0, StatusCode::OK);
    assert_eq!(call(&app, "/api/auth/mfa/setup", Some(&confirmed), None).await.0, StatusCode::CONFLICT);

    let (_, cookie, me) = login(&app, &email, PASSWORD).await;
    let pending = cookie.expect("cookie");
    assert_eq!(me["next"], "mfa");
    assert_eq!(get(&app, &pending, "/api/admin/users").await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(call(&app, "/api/auth/mfa/setup", Some(&pending), None).await.0, StatusCode::CONFLICT);
    let (status, _, problem) = call(&app, "/api/auth/mfa", Some(&pending), Some(json!({ "code": used }))).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(problem["fields"]["code"].is_string());
    let next = json!({ "code": code(&secret, 1) });
    let (status, cookie, _) = call(&app, "/api/auth/mfa", Some(&pending), Some(next)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(get(&app, &cookie.expect("token mới"), "/api/admin/users").await.0, StatusCode::OK);
    assert_eq!(get(&app, &pending, "/api/auth/me").await.0, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn password_is_enough_when_mfa_is_switched_off() {
    let app = TestApp::with_mfa(false).await;
    let user = app.user().await;
    grant(&app, user.id, "admin").await;
    let email = set_password(&app, user.id).await;
    // Người đã bật mã 6 số từ trước cũng vào thẳng.
    sqlx::query("update users set mfa_enabled_at = now(), mfa_secret_encrypted = '\\x00' where id = $1")
        .bind(user.id)
        .execute(&app.pool)
        .await
        .expect("bật hai lớp");
    let (status, cookie, me) = login(&app, &email, PASSWORD).await;
    assert_eq!((status, me["next"].as_str()), (StatusCode::OK, Some("done")));
    assert_eq!(get(&app, &cookie.expect("cookie"), "/api/admin/users").await.0, StatusCode::OK);
    assert_eq!(login(&app, &email, "sai mật khẩu").await.0, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn enabled_mfa_blocks_other_apis_and_guessing_is_limited() {
    let app = TestApp::new().await;
    let user: TestUser = app.user().await;
    sqlx::query("update users set mfa_enabled_at = now(), mfa_secret_encrypted = '\\x00' where id = $1")
        .bind(user.id)
        .execute(&app.pool)
        .await
        .expect("bật hai lớp");
    let path = format!("/api/attempts/{}", Uuid::new_v4());
    let (status, problem) = app.get(&user, &path).await;
    assert_eq!((status, problem["code"].as_str()), (StatusCode::UNAUTHORIZED, Some("mfa_required")));
    // Khóa hỏng nên mỗi lượt lỗi 500, nhưng vẫn bị đếm.
    let body = json!({ "code": "000000" });
    for _ in 0..10 {
        assert_eq!(app.post(&user, "/api/auth/mfa", Some(body.clone())).await.0, StatusCode::INTERNAL_SERVER_ERROR);
    }
    assert_eq!(app.post(&user, "/api/auth/mfa", Some(body)).await.0, StatusCode::TOO_MANY_REQUESTS);
}

/// Token trong thư mới nhất chưa đọc.
pub fn mail_token(app: &TestApp) -> String {
    let mut files: Vec<_> = std::fs::read_dir(&app.state.config.mail_dir)
        .expect("thư mục thư")
        .map(|e| e.expect("tệp thư").path())
        .collect();
    assert_eq!(files.len(), 1);
    let path = files.remove(0);
    let text = std::fs::read_to_string(&path).expect("đọc thư");
    std::fs::remove_file(path).expect("xóa thư");
    let (_, rest) = text.split_once(&format!("{ORIGIN}/dat-mat-khau#token=")).expect("liên kết");
    rest.chars().take_while(char::is_ascii_hexdigit).collect()
}

#[tokio::test]
async fn forgot_password_does_not_reveal_accounts() {
    let app = TestApp::new().await;
    let user = app.user().await;
    let email = set_password(&app, user.id).await;
    for address in [email.as_str(), "khong-co@example.test"] {
        let body = json!({ "email": address });
        for _ in 0..3 {
            let (status, _, value) = call(&app, "/api/auth/password/forgot", None, Some(body.clone())).await;
            assert_eq!((status, value), (StatusCode::ACCEPTED, Value::Null));
        }
        let (status, _, _) = call(&app, "/api/auth/password/forgot", None, Some(body)).await;
        assert_eq!(status, StatusCode::TOO_MANY_REQUESTS);
    }
    let jobs: i64 = sqlx::query_scalar("select count(*) from jobs where kind = 'password_reset'")
        .fetch_one(&app.pool)
        .await
        .expect("đếm việc");
    assert_eq!(jobs, 3);
}

#[tokio::test]
async fn reset_link_works_once_and_ends_old_sessions() {
    let app = TestApp::new().await;
    let user = app.user().await;
    let email = set_password(&app, user.id).await;
    call(&app, "/api/auth/password/forgot", None, Some(json!({ "email": email }))).await;
    lms_api::run_jobs(&app.state).await.expect("chạy việc");
    let token = mail_token(&app);
    let new_password = "một-mật-khẩu-khác-hẳn";
    let body = json!({ "token": token, "password": new_password });
    let short = json!({ "token": token, "password": "ngắn" });
    assert_eq!(call(&app, "/api/auth/password/reset", None, Some(short)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(call(&app, "/api/auth/password/reset", None, Some(body.clone())).await.0, StatusCode::NO_CONTENT);
    assert_eq!(app.get(&user, "/api/auth/me").await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(call(&app, "/api/auth/password/reset", None, Some(body)).await.0, StatusCode::NOT_FOUND);
    assert_eq!(login(&app, &email, PASSWORD).await.0, StatusCode::UNAUTHORIZED);
    assert_eq!(login(&app, &email, new_password).await.0, StatusCode::OK);
}
