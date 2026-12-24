//! Lớp: người ngoài và sai vai nhận 404; trang tra chứng chỉ có giới hạn.
use axum::http::{Method, StatusCode};
use serde_json::json;
use uuid::Uuid;

use super::support::{TestApp, classroom::*};

#[tokio::test]
async fn outsiders_get_404_on_every_class_path() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let other = classroom(&app, false).await;
    let who = learner(&app, &room).await;
    let enrollment = format!("/api/enrollments/{}", who.enrollment);
    let reason = "Lý do đủ mười ký tự";
    let entries = json!({ "entries": [{ "enrollmentId": who.enrollment, "present": true }] });
    let attendance = room.path(&format!("/sessions/{}/attendance", room.session_id));
    // Nhân sự lớp khác và chính học viên đều không phải nhân sự lớp này.
    for user in [&other.coordinator, &other.instructor, &who.user] {
        for path in [room.path(""), room.path("/learners"), room.path("/release"), room.path("/grading"), attendance.clone()] {
            assert_eq!(app.get(user, &path).await.0, StatusCode::NOT_FOUND, "{path}");
        }
        assert_eq!(app.put(user, &attendance, entries.clone()).await.0, StatusCode::NOT_FOUND);
        let learners = json!({ "learners": [{ "email": "x@example.test", "fullName": "X" }] });
        assert_eq!(app.post(user, &room.path("/enrollments"), Some(learners)).await.0, StatusCode::NOT_FOUND);
        let release = json!({ "expectedReady": 1 });
        assert_eq!(app.post(user, &room.path("/release"), Some(release)).await.0, StatusCode::NOT_FOUND);
        let record = json!({ "criterionId": room.practical, "status": "met" });
        assert_eq!(app.post(user, &format!("{enrollment}/evidence"), Some(record)).await.0, StatusCode::NOT_FOUND);
        let exempt = json!({ "criterionId": room.attendance, "reason": reason });
        assert_eq!(app.post(user, &format!("{enrollment}/exemptions"), Some(exempt)).await.0, StatusCode::NOT_FOUND);
    }
    let history = format!("{enrollment}/evidence/{}", room.practical);
    assert_eq!(app.get(&who.user, &history).await.0, StatusCode::OK);
    assert_eq!(app.get(&other.instructor, &history).await.0, StatusCode::NOT_FOUND);
    let mine = format!("/api/me/enrollments/{}", who.enrollment);
    assert_eq!(app.get(&who.user, &mine).await.0, StatusCode::OK);
    assert_eq!(app.get(&room.instructor, &mine).await.0, StatusCode::NOT_FOUND);
    let (_, list) = app.get(&other.coordinator, "/api/classes").await;
    assert_eq!(list["items"].as_array().map(Vec::len), Some(1));
    assert_eq!(app.get(&who.user, "/api/course-versions").await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.send(Method::GET, "/api/classes", None, None, None).await.0, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn each_staff_role_keeps_to_its_own_writes() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let who = learner(&app, &room).await;
    let enrollment = format!("/api/enrollments/{}", who.enrollment);
    let record = json!({ "criterionId": room.practical, "status": "met" });
    let evidence = format!("{enrollment}/evidence");
    assert_eq!(app.post(&room.coordinator, &evidence, Some(record)).await.0, StatusCode::NOT_FOUND);
    let system = json!({ "criterionId": room.exam, "status": "met" });
    assert_eq!(app.post(&room.instructor, &evidence, Some(system)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let exempt = json!({ "criterionId": room.attendance, "reason": "Đã học buổi bù ở lớp khác" });
    let exemptions = format!("{enrollment}/exemptions");
    assert_eq!(app.post(&room.instructor, &exemptions, Some(exempt.clone())).await.0, StatusCode::NOT_FOUND);
    for _ in 0..2 {
        assert_eq!(app.post(&room.coordinator, &exemptions, Some(exempt.clone())).await.0, StatusCode::OK);
    }
    assert_eq!(count(&app, "select count(*) from evidence where status = 'exempt'").await, 1);
    assert_eq!(app.get(&room.instructor, &room.path("/release")).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.get(&room.coordinator, &room.path("/grading")).await.0, StatusCode::NOT_FOUND);

    let input = json!({ "versionId": room.version_id, "code": "MOI-1", "title": "Lớp mới", "kind": "scheduled",
                        "capacity": 10, "startsOn": "2030-01-01", "endsOn": "2030-01-02",
                        "instructorEmails": [], "sessions": [] });
    assert_eq!(app.post(&room.instructor, "/api/classes", Some(input.clone())).await.0, StatusCode::NOT_FOUND);
    let (status, created) = app.post(&room.coordinator, "/api/classes", Some(input.clone())).await;
    assert_eq!((status, &created["myRoles"]), (StatusCode::CREATED, &json!(["coordinator"])));
    assert_eq!(app.post(&room.coordinator, "/api/classes", Some(input.clone())).await.0, StatusCode::CONFLICT);
    let mut unknown = input.clone();
    unknown["versionId"] = json!(Uuid::new_v4());
    assert_eq!(app.post(&room.coordinator, "/api/classes", Some(unknown)).await.0, StatusCode::NOT_FOUND);
    let mut stranger = input;
    stranger["code"] = json!("MOI-2");
    stranger["instructorEmails"] = json!(["khong-co@example.test"]);
    let (status, problem) = app.post(&room.coordinator, "/api/classes", Some(stranger)).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(problem["fields"]["instructorEmails"].is_string());
}

#[tokio::test]
async fn certificate_lookup_is_rate_limited() {
    let app = TestApp::new().await;
    let path = "/api/certificates/00000000000000000000000000000000";
    for _ in 0..60 {
        assert_eq!(app.send(Method::GET, path, None, None, None).await.0, StatusCode::NOT_FOUND);
    }
    assert_eq!(app.send(Method::GET, path, None, None, None).await.0, StatusCode::TOO_MANY_REQUESTS);
}
