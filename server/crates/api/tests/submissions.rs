//! Bài nộp và nhận xét chéo: đã nộp thì khóa, người nhận xét không thấy tên.
mod support;

use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header},
};
use serde_json::json;
use support::{ORIGIN, TestApp, TestUser, coursework::{coursework, grade, join, submit}, files::PDF};
use tower::ServiceExt;

async fn attach(app: &TestApp, user: &TestUser, submission: &str, name: &str) -> StatusCode {
    let request = Request::builder()
        .method(Method::POST)
        .uri(format!("/api/submissions/{submission}/files?name={name}"))
        .header(header::COOKIE, &user.cookie)
        .header(header::ORIGIN, ORIGIN)
        .body(Body::from(PDF.to_vec()))
        .expect("request");
    lms_api::router(app.state.clone()).oneshot(request).await.expect("router").status()
}

#[tokio::test]
async fn submitted_work_is_locked() {
    let app = TestApp::new().await;
    let work = coursework(&app).await;
    let (who, other) = (join(&app, &work).await, join(&app, &work).await);
    let start = format!("/api/enrollments/{}/assignments/{}/submissions", who.enrollment, work.assignment_id);
    assert_eq!(app.post(&other.user, &start, None).await.0, StatusCode::NOT_FOUND);
    let sent = submit(&app, &work, &who).await;
    let path = format!("/api/submissions/{sent}");

    let (status, problem) = app.put(&who.user, &path, json!({ "rowVersion": 3, "body": "đổi" })).await;
    assert_eq!((status, problem["code"].as_str()), (StatusCode::CONFLICT, Some("submission_closed")));
    assert_eq!(attach(&app, &who.user, &sent, "muon.pdf").await, StatusCode::CONFLICT);
    assert_eq!(app.post(&who.user, &start, None).await.0, StatusCode::CONFLICT);
    // Gửi lại lệnh nộp trả kết quả cũ, không tạo lần mới.
    assert_eq!(app.post(&who.user, &format!("{path}/submission"), None).await.0, StatusCode::OK);
    assert_eq!(app.put(&other.user, &path, json!({ "rowVersion": 3, "body": "x" })).await.0, StatusCode::NOT_FOUND);
    // Học viên không đọc đường của người chấm, kể cả bài của mình.
    assert_eq!(app.get(&who.user, &path).await.0, StatusCode::NOT_FOUND);

    let (status, graded) = grade(&app, &work, &sent, 8).await;
    assert_eq!((status, &graded["passed"]), (StatusCode::OK, &json!(true)));
    assert_eq!(grade(&app, &work, &sent, 1).await.0, StatusCode::CONFLICT);
}

#[tokio::test]
async fn peer_reviewers_see_no_names() {
    let app = TestApp::new().await;
    let work = coursework(&app).await;
    let (first, second, third) = (join(&app, &work).await, join(&app, &work).await, join(&app, &work).await);
    sqlx::query("update users set full_name = 'Tên Bí Mật' where id = $1")
        .bind(first.user.id)
        .execute(&app.pool)
        .await
        .expect("đổi tên");
    let start = format!("/api/enrollments/{}/assignments/{}/submissions", first.enrollment, work.assignment_id);
    let (_, draft) = app.post(&first.user, &start, None).await;
    let target = draft["id"].as_str().expect("lần nộp").to_owned();
    assert_eq!(attach(&app, &first.user, &target, "Ten-Bi-Mat.pdf").await, StatusCode::CREATED);
    let path = format!("/api/submissions/{target}");
    assert_eq!(app.post(&first.user, &format!("{path}/submission"), None).await.0, StatusCode::OK);
    submit(&app, &work, &second).await;

    let (_, mine) = app.get(&second.user, "/api/me/peer-reviews").await;
    assert_eq!(mine["items"][0]["submissionId"], json!(target));
    let review = format!("{path}/peer-review");
    let (status, seen) = app.get(&second.user, &review).await;
    assert_eq!(status, StatusCode::OK);
    let text = seen.to_string();
    assert!(!text.contains("Bí Mật") && !text.contains("Bi-Mat"), "{text}");
    assert_eq!(seen["files"][0]["fileName"], "tep-1.pdf");
    assert_eq!(app.get(&third.user, &review).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.get(&second.user, &path).await.0, StatusCode::NOT_FOUND);

    let half = json!({ "scores": {}, "comment": "ổn", "done": true });
    assert_eq!(app.put(&second.user, &review, half).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let full = json!({ "scores": { "r1": 9 }, "comment": "ổn", "done": true });
    assert_eq!(app.put(&second.user, &review, full.clone()).await.0, StatusCode::OK);
    assert_eq!(app.put(&second.user, &review, full).await.0, StatusCode::CONFLICT);
}
