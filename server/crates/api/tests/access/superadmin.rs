//! Quản trị: thấy mọi lớp nhưng giữ luật trung thực; khóa tài khoản có hiệu lực ngay.
use axum::http::StatusCode;
use serde_json::json;

use super::support::{TestApp, TestUser, classroom::*};

fn status_of(user: &TestUser) -> String {
    format!("/api/admin/users/{}/status", user.id)
}

#[tokio::test]
async fn admin_works_in_any_class_and_is_logged() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let admin = staff(&app, "admin").await;
    let who = learner(&app, &room).await;

    let (status, detail) = app.get(&admin, &room.path("")).await;
    assert_eq!((status, &detail["myRoles"]), (StatusCode::OK, &json!(["instructor", "coordinator"])));
    let (_, classes) = app.get(&admin, "/api/classes?pageSize=100").await;
    assert_eq!(classes["total"], 2);
    for path in [room.path("/learners"), room.path("/release"), room.path("/grading")] {
        assert_eq!(app.get(&admin, &path).await.0, StatusCode::OK, "{path}");
    }
    let record = json!({ "criterionId": room.practical, "status": "met" });
    let evidence = format!("/api/enrollments/{}/evidence", who.enrollment);
    assert_eq!(app.post(&admin, &evidence, Some(record)).await.0, StatusCode::OK);
    assert_eq!(count(&app, "select count(*) from audit_log where action = 'evidence.recorded'").await, 1);
    // Quản trị không làm bài thay học viên.
    let start = format!("/api/exams/{}/attempts", room.exam_id);
    let body = json!({ "enrollmentId": who.enrollment });
    assert_eq!(app.post(&admin, &start, Some(body)).await.0, StatusCode::NOT_FOUND);
    let missing = format!("/api/classes/{}/learners", admin.id);
    assert_eq!(app.get(&admin, &missing).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn admin_cannot_record_or_release_for_themselves() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let admin = staff(&app, "admin").await;
    let own = Learner { enrollment: app.enroll_in(room.class_id, admin.id).await, user: admin };
    let record = json!({ "criterionId": room.practical, "status": "met" });
    let evidence = format!("/api/enrollments/{}/evidence", own.enrollment);
    assert_eq!(app.post(&own.user, &evidence, Some(record)).await.0, StatusCode::NOT_FOUND);
    attend_and_practise(&app, &room, &own).await;
    take_exam(&app, &room, &own).await;
    let (_, preview) = app.get(&own.user, &room.path("/release")).await;
    assert_eq!(preview["ready"], json!([]));
    let release = room.path("/release");
    assert_eq!(app.post(&own.user, &release, Some(release_of(&[&own]))).await.0, StatusCode::CONFLICT);
    // Người khác công bố được.
    assert_eq!(app.post(&room.coordinator, &release, Some(release_of(&[&own]))).await.0, StatusCode::OK);
}

#[tokio::test]
async fn disabling_ends_sessions_at_once_and_keeps_one_admin() {
    let app = TestApp::new().await;
    let (first, second) = (staff(&app, "admin").await, staff(&app, "admin").await);
    let user = app.user().await;
    let body = json!({ "disabled": true, "reason": "Nghỉ việc từ hôm nay" });
    assert_eq!(app.put(&first, &status_of(&first), body.clone()).await.0, StatusCode::CONFLICT);
    assert_eq!(app.put(&first, &status_of(&user), body.clone()).await.0, StatusCode::OK);
    assert_eq!(app.get(&user, "/api/auth/me").await.0, StatusCode::UNAUTHORIZED);

    let (one, two) = (status_of(&second), status_of(&first));
    let (a, b) = tokio::join!(app.put(&first, &one, body.clone()), app.put(&second, &two, body.clone()));
    let done = [a.0, b.0].into_iter().filter(|s| *s == StatusCode::OK).count();
    assert_eq!(done, 1, "{a:?} {b:?}");
    let active = "select count(*) from memberships m join users u on u.id = m.user_id
                  where m.role = 'admin' and u.disabled_at is null";
    assert_eq!(count(&app, active).await, 1);
}
