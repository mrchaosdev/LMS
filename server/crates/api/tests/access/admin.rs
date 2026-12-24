//! Quản trị: 404 cho người khác, tạo tài khoản, đổi vai trò, nhật ký.
use axum::http::{Method, StatusCode};
use serde_json::json;
use uuid::Uuid;

use super::{call, grant, login, mail_token, support::{TestApp, TestUser}};

/// Quản trị có phiên đã qua mã 6 số.
async fn admin(app: &TestApp) -> TestUser {
    let user = app.user().await;
    grant(app, user.id, "admin").await;
    sqlx::query("update sessions set mfa_at = now() where user_id = $1")
        .bind(user.id)
        .execute(&app.pool)
        .await
        .expect("đánh dấu đã xác thực");
    user
}

#[tokio::test]
async fn others_get_404_on_every_admin_path() {
    let app = TestApp::new().await;
    let user = app.user().await;
    let target = format!("/api/admin/users/{}", user.id);
    for path in ["/api/admin/users", "/api/admin/audit"] {
        assert_eq!(app.get(&user, path).await.0, StatusCode::NOT_FOUND, "{path}");
        assert_eq!(app.send(Method::GET, path, None, None, None).await.0, StatusCode::UNAUTHORIZED);
    }
    let input = json!({ "email": "x@example.test", "fullName": "X", "roles": [] });
    assert_eq!(app.post(&user, "/api/admin/users", Some(input)).await.0, StatusCode::NOT_FOUND);
    let roles = json!({ "roles": [{ "role": "admin" }] });
    assert_eq!(app.put(&user, &format!("{target}/roles"), roles).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.post(&user, &format!("{target}/mfa-reset"), None).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn created_user_sets_a_password_from_the_mail() {
    let app = TestApp::new().await;
    let admin = admin(&app).await;
    let input = json!({ "email": "moi@example.test", "fullName": "Người mới", "roles": [{ "role": "learner" }] });
    let (status, created) = app.post(&admin, "/api/admin/users", Some(input.clone())).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(created["roles"][0]["role"], "learner");
    assert_eq!(app.post(&admin, "/api/admin/users", Some(input)).await.0, StatusCode::CONFLICT);
    for role in [json!({ "role": "employer" }), json!({ "role": "admin", "organizationId": Uuid::new_v4() }),
                 json!({ "role": "learner", "organizationId": Uuid::new_v4() })] {
        let bad = json!({ "email": "khac@example.test", "fullName": "K", "roles": [role] });
        let (status, problem) = app.post(&admin, "/api/admin/users", Some(bad)).await;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
        assert!(problem["fields"]["roles"].is_string());
    }

    lms_api::run_jobs(&app.state).await.expect("chạy việc");
    let body = json!({ "token": mail_token(&app), "password": super::PASSWORD });
    assert_eq!(call(&app, "/api/auth/password/reset", None, Some(body)).await.0, StatusCode::NO_CONTENT);
    assert_eq!(login(&app, "moi@example.test", super::PASSWORD).await.0, StatusCode::OK);

    let (status, audit) = app.get(&admin, "/api/admin/audit").await;
    assert_eq!(status, StatusCode::OK);
    let actions: Vec<_> = audit["items"].as_array().expect("dòng").iter().map(|e| e["action"].clone()).collect();
    assert_eq!(actions, [json!("user.password_set"), json!("user.created")]);
    assert!(!audit.to_string().contains("moi@example.test"));
    let (status, found) = app.get(&admin, "/api/admin/users?q=MOI%40").await;
    assert_eq!((status, found["items"].as_array().map(Vec::len)), (StatusCode::OK, Some(1)));
    assert_eq!((&found["total"], &found["page"], &found["pageSize"]), (&json!(1), &json!(1), &json!(20)));
    assert_eq!(app.get(&admin, "/api/admin/users?pageSize=30").await.0, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn role_change_and_mfa_reset_end_sessions() {
    let app = TestApp::new().await;
    let admin = admin(&app).await;
    let user = app.user().await;
    let path = format!("/api/admin/users/{}", user.id);
    let roles = json!({ "roles": [{ "role": "instructor" }] });
    assert_eq!(app.put(&admin, &format!("{path}/roles"), roles).await.0, StatusCode::OK);
    assert_eq!(app.get(&user, "/api/auth/me").await.0, StatusCode::UNAUTHORIZED);

    let other = app.user().await;
    let reset = format!("/api/admin/users/{}/mfa-reset", other.id);
    assert_eq!(app.post(&admin, &reset, None).await.0, StatusCode::NO_CONTENT);
    assert_eq!(app.get(&other, "/api/auth/me").await.0, StatusCode::UNAUTHORIZED);

    let own = format!("/api/admin/users/{}/roles", admin.id);
    let body = json!({ "roles": [] });
    assert_eq!(app.put(&admin, &own, body.clone()).await.0, StatusCode::CONFLICT);
    let missing = format!("/api/admin/users/{}/roles", Uuid::new_v4());
    assert_eq!(app.put(&admin, &missing, body).await.0, StatusCode::NOT_FOUND);
    let (status, _) = app.send(Method::POST, &reset, Some(&admin.cookie), Some("https://evil.test"), None).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
}
