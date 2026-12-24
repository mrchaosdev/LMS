//! Đăng ký giữ chỗ: khách gửi, nhân sự xử lý và ghi danh.
mod support;

use axum::http::StatusCode;
use serde_json::{Value, json};
use support::{
    TestApp, TestUser,
    catalog::{Listed, listed},
    classroom::{count, learner, staff},
};
use uuid::Uuid;

const REGISTRATIONS: &str = "select count(*) from registrations";

/// Gửi một đăng ký rồi trả dòng mới nhất như người xử lý nhìn thấy.
async fn submitted(app: &TestApp, desk: &TestUser, body: Value) -> Value {
    assert_eq!(app.register(Uuid::new_v4(), body).await.0, StatusCode::CREATED);
    app.get(desk, "/api/registrations").await.1["items"][0].clone()
}

fn enroll_path(row: &Value) -> String {
    format!("/api/registrations/{}/enroll", row["id"].as_str().expect("đăng ký"))
}

fn into(row: &Value, at: &Listed) -> Value {
    json!({ "version": row["version"], "classId": at.room.class_id })
}

#[tokio::test]
async fn resending_the_same_key_keeps_one_registration() {
    let app = TestApp::new().await;
    let course = listed(&app, "khoa", "Khóa").await;
    let key = Uuid::new_v4();
    let (status, first) = app.register(key, course.registration("mai@example.test")).await;
    assert_eq!(status, StatusCode::CREATED);
    let (status, second) = app.register(key, course.registration("mai@example.test")).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(first["reference"], second["reference"]);
    assert_eq!(app.register(key, course.registration("khac@example.test")).await.0, StatusCode::CONFLICT);
    let (_, another) = app.register(Uuid::new_v4(), course.registration("mai@example.test")).await;
    assert_ne!(another["reference"], first["reference"]);
    assert_eq!(count(&app, REGISTRATIONS).await, 2);
    assert_eq!(count(&app, "select count(*) from jobs where kind = 'registration_received'").await, 2);
}

#[tokio::test]
async fn honeypot_writes_nothing_and_sixth_try_is_limited() {
    let app = TestApp::new().await;
    let course = listed(&app, "khoa", "Khóa").await;
    let mut body = course.registration("may@example.test");
    body["website"] = json!("http://spam.test");
    let (status, answer) = app.register(Uuid::new_v4(), body.clone()).await;
    assert_eq!(status, StatusCode::CREATED);
    assert!(answer["reference"].is_string());
    assert_eq!(count(&app, REGISTRATIONS).await, 0);
    for _ in 0..4 {
        assert_eq!(app.register(Uuid::new_v4(), body.clone()).await.0, StatusCode::CREATED);
    }
    assert_eq!(app.register(Uuid::new_v4(), body).await.0, StatusCode::TOO_MANY_REQUESTS);
}

#[tokio::test]
async fn full_unlisted_or_invalid_is_refused() {
    let app = TestApp::new().await;
    let course = listed(&app, "khoa", "Khóa").await;
    sqlx::query("update classes set capacity = 1 where id = $1")
        .bind(course.room.class_id)
        .execute(&app.pool)
        .await
        .expect("thu nhỏ lớp");
    learner(&app, &course.room).await;
    let body = course.registration("mai@example.test");
    assert_eq!(app.register(Uuid::new_v4(), body.clone()).await.0, StatusCode::CONFLICT);

    let mut unknown = body.clone();
    unknown["courseSlug"] = json!("khong-co");
    assert_eq!(app.register(Uuid::new_v4(), unknown).await.0, StatusCode::NOT_FOUND);
    let mut refused = body.clone();
    refused["consent"] = json!(false);
    assert_eq!(app.register(Uuid::new_v4(), refused).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let mut seats = body.clone();
    seats["seats"] = json!(3);
    assert_eq!(app.register(Uuid::new_v4(), seats).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(count(&app, REGISTRATIONS).await, 0);
}

#[tokio::test]
async fn coordinator_enrolls_new_and_existing_people() {
    let app = TestApp::new().await;
    let course = listed(&app, "khoa", "Khóa").await;
    let desk = &course.room.coordinator;
    let existing = app.user().await;
    let email: String = sqlx::query_scalar("select email from users where id = $1")
        .bind(existing.id)
        .fetch_one(&app.pool)
        .await
        .expect("email");

    for address in ["nguoi-moi@example.test", email.as_str()] {
        let row = submitted(&app, desk, course.registration(address)).await;
        let (status, done) = app.post(desk, &enroll_path(&row), Some(into(&row, &course))).await;
        assert_eq!(status, StatusCode::OK, "{address}");
        assert_eq!(done["status"], "enrolled");
        let again = app.post(desk, &enroll_path(&row), Some(into(&done, &course))).await;
        assert_eq!(again.0, StatusCode::CONFLICT);
    }
    assert_eq!(count(&app, "select count(*) from enrollments").await, 2);
    let matching = count(&app, "select count(*) from users where email = 'nguoi-moi@example.test'").await;
    assert_eq!(matching, 1);
}

#[tokio::test]
async fn enrolling_refuses_companies_other_courses_and_full_classes() {
    let app = TestApp::new().await;
    let course = listed(&app, "khoa", "Khóa").await;
    let other = listed(&app, "khoa-khac", "Khóa khác").await;
    let admin = staff(&app, "admin").await;

    let mut body = course.registration("cong-ty@example.test");
    body["company"] = json!("Công ty A");
    body["seats"] = json!(3);
    let company = submitted(&app, &admin, body).await;
    let status = app.post(&admin, &enroll_path(&company), Some(into(&company, &course))).await.0;
    assert_eq!(status, StatusCode::CONFLICT);

    let row = submitted(&app, &admin, course.registration("mai@example.test")).await;
    let status = app.post(&admin, &enroll_path(&row), Some(into(&row, &other))).await.0;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    // Người không phụ trách lớp không ghi danh được.
    let outsider = &other.room.coordinator;
    let status = app.post(outsider, &enroll_path(&row), Some(into(&row, &course))).await.0;
    assert_eq!(status, StatusCode::NOT_FOUND);

    sqlx::query("update classes set capacity = 1 where id = $1")
        .bind(course.room.class_id)
        .execute(&app.pool)
        .await
        .expect("thu nhỏ lớp");
    learner(&app, &course.room).await;
    let status = app.post(&admin, &enroll_path(&row), Some(into(&row, &course))).await.0;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(count(&app, "select count(*) from enrollments").await, 1);
    assert_eq!(count(&app, "select count(*) from registrations where status = 'enrolled'").await, 0);
}

#[tokio::test]
async fn only_the_desk_sees_and_updates_registrations() {
    let app = TestApp::new().await;
    let course = listed(&app, "khoa", "Khóa").await;
    let desk = &course.room.coordinator;
    let row = submitted(&app, desk, course.registration("mai@example.test")).await;
    let path = format!("/api/registrations/{}", row["id"].as_str().expect("đăng ký"));
    let change = json!({ "version": row["version"], "status": "contacted", "staffNote": "Đã gọi" });

    let pupil = learner(&app, &course.room).await;
    for user in [&pupil.user, &course.room.instructor] {
        assert_eq!(app.get(user, "/api/registrations").await.0, StatusCode::NOT_FOUND);
        assert_eq!(app.put(user, &path, change.clone()).await.0, StatusCode::NOT_FOUND);
        let status = app.post(user, &enroll_path(&row), Some(into(&row, &course))).await.0;
        assert_eq!(status, StatusCode::NOT_FOUND);
    }
    let finance = staff(&app, "finance").await;
    assert_eq!(app.get(&finance, "/api/registrations?q=tran%20thi").await.1["total"], 1);
    assert_eq!(app.get(&finance, "/api/registrations?kind=company").await.1["total"], 0);
    let (status, updated) = app.put(&finance, &path, change.clone()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(updated["status"], "contacted");
    assert_eq!(app.put(&finance, &path, change).await.0, StatusCode::CONFLICT);
}
