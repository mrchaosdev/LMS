//! Công bố, chứng chỉ, chấm tự luận, ghi danh và hạn học.
mod support;

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use support::{TestApp, classroom::*};

#[tokio::test]
async fn release_issues_once_and_certificate_can_be_checked_and_withdrawn() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let done = ready_learner(&app, &room).await;
    let waiting = learner(&app, &room).await;

    let (status, preview) = app.get(&room.coordinator, &room.path("/release")).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(preview["ready"].as_array().map(Vec::len), Some(1));
    assert_eq!(preview["held"][0]["enrollmentId"], waiting.enrollment.to_string());
    assert_eq!(preview["held"][0]["reasons"].as_array().map(Vec::len), Some(3));

    let release = room.path("/release");
    let stale = release_of(&[&done, &waiting]);
    assert_eq!(app.post(&room.coordinator, &release, Some(stale)).await.0, StatusCode::CONFLICT);
    assert_eq!(count(&app, "select count(*) from decisions").await, 0);
    let zero = release_of(&[]);
    assert_eq!(app.post(&room.coordinator, &release, Some(zero)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let body = release_of(&[&done]);
    let (status, result) = app.post(&room.coordinator, &release, Some(body.clone())).await;
    assert_eq!((status, result), (StatusCode::OK, json!({ "released": 1, "held": 1 })));
    assert_eq!(app.post(&room.coordinator, &release, Some(body)).await.0, StatusCode::CONFLICT);
    assert_eq!(count(&app, "select count(*) from certificates").await, 1);
    assert_eq!(count(&app, "select count(*) from jobs where kind = 'certificate_issued'").await, 1);
    assert_eq!(count(&app, "select count(*) from audit_log where action = 'results.released'").await, 1);
    lms_api::run_jobs(&app.state).await.expect("chạy việc");
    assert_eq!(count(&app, "select count(*) from jobs where done_at is null").await, 0);

    // Đã công bố thì không sửa bằng chứng được nữa.
    let evidence = format!("/api/enrollments/{}/evidence", done.enrollment);
    let body = json!({ "criterionId": room.practical, "status": "failed" });
    let (status, problem) = app.post(&room.instructor, &evidence, Some(body)).await;
    assert_eq!((status, &problem["code"]), (StatusCode::CONFLICT, &json!("already_released")));

    let (_, mine) = app.get(&done.user, "/api/me/enrollments").await;
    assert_eq!((&mine["items"][0]["released"], &mine["items"][0]["done"], &mine["items"][0]["total"]), (&json!(true), &json!(3), &json!(3)));
    let code = mine["items"][0]["certificateCode"].as_str().expect("mã chứng chỉ");
    let verify = format!("/api/certificates/{code}");
    let (status, certificate) = app.send(Method::GET, &verify, None, None, None).await;
    assert_eq!(status, StatusCode::OK);
    let mut keys: Vec<&String> = certificate.as_object().expect("chứng chỉ").keys().collect();
    keys.sort();
    assert_eq!(keys, ["courseTitle", "expiresOn", "fullName", "issuedAt", "publicCode", "status"]);
    assert_eq!(app.send(Method::GET, &format!("{verify}/qr.svg"), None, None, None).await.0, StatusCode::OK);
    let unknown = "/api/certificates/00000000000000000000000000000000";
    assert_eq!(app.send(Method::GET, unknown, None, None, None).await.0, StatusCode::NOT_FOUND);

    let withdraw = format!("{verify}/withdraw");
    let body = json!({ "reason": "Cấp nhầm người trong lớp" });
    assert_eq!(app.post(&room.instructor, &withdraw, Some(body.clone())).await.0, StatusCode::NOT_FOUND);
    let short = json!({ "reason": "ngắn" });
    assert_eq!(app.post(&room.coordinator, &withdraw, Some(short)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let (status, withdrawn) = app.post(&room.coordinator, &withdraw, Some(body.clone())).await;
    assert_eq!((status, &withdrawn["status"]), (StatusCode::OK, &json!("withdrawn")));
    assert_eq!(app.post(&room.coordinator, &withdraw, Some(body)).await.0, StatusCode::CONFLICT);
}

#[tokio::test]
async fn two_releases_at_once_publish_once() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let mut ready = Vec::new();
    for _ in 0..3 {
        ready.push(ready_learner(&app, &room).await);
    }
    let path = room.path("/release");
    let body = release_of(&ready.iter().collect::<Vec<_>>());
    let (first, second) = tokio::join!(
        app.post(&room.coordinator, &path, Some(body.clone())),
        app.post(&room.coordinator, &path, Some(body.clone())),
    );
    let mut statuses = [first.0, second.0];
    statuses.sort();
    assert_eq!(statuses, [StatusCode::OK, StatusCode::CONFLICT]);
    assert_eq!(count(&app, "select count(*) from certificates").await, 3);
    assert_eq!(count(&app, "select count(*) from jobs where kind = 'certificate_issued'").await, 3);
}

#[tokio::test]
async fn another_person_with_the_same_count_is_not_released() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let seen = ready_learner(&app, &room).await;
    let swapped = learner(&app, &room).await;
    // Sau khi xem trước: người cũ bị chấm lại không đạt, người khác vừa đủ điều kiện.
    let record = json!({ "criterionId": room.practical, "status": "failed" });
    let path = format!("/api/enrollments/{}/evidence", seen.enrollment);
    assert_eq!(app.post(&room.instructor, &path, Some(record)).await.0, StatusCode::OK);
    attend_and_practise(&app, &room, &swapped).await;
    take_exam(&app, &room, &swapped).await;
    let release = room.path("/release");
    assert_eq!(app.post(&room.coordinator, &release, Some(release_of(&[&seen]))).await.0, StatusCode::CONFLICT);
    assert_eq!(count(&app, "select count(*) from decisions").await, 0);
}

#[tokio::test]
async fn whoever_recorded_the_practical_cannot_release_it() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let who = ready_learner(&app, &room).await;
    sqlx::query("insert into evidence (enrollment_id, criterion_id, status, recorded_by) values ($1, $2, 'met', $3)")
        .bind(who.enrollment)
        .bind(room.practical)
        .bind(room.coordinator.id)
        .execute(&app.pool)
        .await
        .expect("ghi thực hành");
    let (_, preview) = app.get(&room.coordinator, &room.path("/release")).await;
    assert_eq!(preview["held"][0]["reasons"][0]["kind"], "recorded_by_you");
    let body = release_of(&[&who]);
    assert_eq!(app.post(&room.coordinator, &room.path("/release"), Some(body)).await.0, StatusCode::CONFLICT);
}

#[tokio::test]
async fn written_score_is_hidden_from_the_learner_until_release() {
    let app = TestApp::new().await;
    let room = classroom(&app, true).await;
    let who = learner(&app, &room).await;
    attend_and_practise(&app, &room, &who).await;
    let submitted = take_exam(&app, &room, &who).await;
    assert_eq!((&submitted["status"], &submitted["score"]), (&json!("submitted"), &Value::Null));
    let attempt = submitted["attemptId"].as_str().expect("lượt thi");

    let (_, queue) = app.get(&room.instructor, &room.path("/grading")).await;
    assert_eq!(queue["items"][0]["attemptId"], attempt);
    assert!(queue["items"][0].get("fullName").is_none());
    let grading = format!("/api/attempts/{attempt}/grading");
    assert_eq!(app.get(&who.user, &grading).await.0, StatusCode::NOT_FOUND);
    let (_, essays) = app.get(&room.instructor, &grading).await;
    assert_eq!(essays[0]["answer"], "bài viết");
    let question = room.written_id.expect("câu tự luận");
    let too_much = json!({ "grades": [{ "questionId": question, "points": 6 }] });
    assert_eq!(app.post(&room.instructor, &grading, Some(too_much)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let body = json!({ "grades": [{ "questionId": question, "points": 4 }] });
    let (status, result) = app.post(&room.instructor, &grading, Some(body.clone())).await;
    assert_eq!((status, &result["score"], &result["passed"]), (StatusCode::OK, &json!(9), &json!(true)));
    assert_eq!(app.post(&room.instructor, &grading, Some(body)).await.0, StatusCode::CONFLICT);
    assert_eq!(app.get(&room.instructor, &grading).await.0, StatusCode::CONFLICT);

    let mine = format!("/api/me/enrollments/{}", who.enrollment);
    let history = format!("/api/enrollments/{}/evidence/{}", who.enrollment, room.exam);
    assert_eq!(app.get(&who.user, &mine).await.1["exams"][0]["last"]["score"], Value::Null);
    assert_eq!(app.get(&who.user, &history).await.1[0]["detail"], json!({}));
    assert_eq!(app.get(&room.instructor, &history).await.1[0]["detail"]["score"], 9);
    let release = release_of(&[&who]);
    assert_eq!(app.post(&room.coordinator, &room.path("/release"), Some(release)).await.0, StatusCode::OK);
    assert_eq!(app.get(&who.user, &mine).await.1["exams"][0]["last"]["score"], 9);
}

#[tokio::test]
async fn enrolling_twice_is_safe_and_capacity_is_all_or_nothing() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    sqlx::query("update classes set capacity = 2 where id = $1")
        .bind(room.class_id)
        .execute(&app.pool)
        .await
        .expect("sĩ số");
    let path = room.path("/enrollments");
    let person = |email: &str| json!({ "email": email, "fullName": "Học viên" });
    let two = json!({ "learners": [person("a@example.test"), person("A@example.test"), person("b@example.test")] });
    let (status, result) = app.post(&room.coordinator, &path, Some(two.clone())).await;
    assert_eq!((status, result), (StatusCode::OK, json!({ "added": 2, "already": 0, "blocked": [] })));
    let (_, again) = app.post(&room.coordinator, &path, Some(two)).await;
    assert_eq!(again, json!({ "added": 0, "already": 2, "blocked": [] }));
    let third = json!({ "learners": [person("c@example.test")] });
    let (status, problem) = app.post(&room.coordinator, &path, Some(third)).await;
    assert_eq!((status, &problem["code"]), (StatusCode::CONFLICT, &json!("class_full")));
    assert_eq!(count(&app, "select count(*) from users where email = 'c@example.test'").await, 0);
    assert_eq!(count(&app, "select count(*) from jobs where kind = 'password_setup'").await, 2);
    let bad = json!({ "learners": [person("sai")] });
    assert_eq!(app.post(&room.coordinator, &path, Some(bad)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn expired_learner_cannot_start_until_extended() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    sqlx::query("update classes set kind = 'self_paced', access_days = 10 where id = $1")
        .bind(room.class_id)
        .execute(&app.pool)
        .await
        .expect("lớp tự học");
    let who = learner(&app, &room).await;
    sqlx::query("update enrollments set expires_at = now() - interval '1 day' where id = $1")
        .bind(who.enrollment)
        .execute(&app.pool)
        .await
        .expect("cho hết hạn");

    let start = format!("/api/exams/{}/attempts", room.exam_id);
    let body = json!({ "enrollmentId": who.enrollment });
    let (status, problem) = app.post(&who.user, &start, Some(body.clone())).await;
    assert_eq!((status, &problem["code"]), (StatusCode::CONFLICT, &json!("enrollment_expired")));
    let scorm = format!("/api/enrollments/{}/lessons/{}/scorm", who.enrollment, room.lesson_id);
    assert_eq!(app.get(&who.user, &scorm).await.1["code"], "enrollment_expired");
    let state = json!({ "sequence": 1, "lessonStatus": "completed", "lessonLocation": "", "suspendData": "",
                        "practiceScore": null, "totalSeconds": 1 });
    assert_eq!(app.put(&who.user, &scorm, state).await.1["code"], "enrollment_expired");

    let extension = format!("/api/enrollments/{}/extension", who.enrollment);
    let past = json!({ "expiresAt": "2000-01-01T00:00:00Z", "reason": "Xin thêm thời gian học" });
    assert_eq!(app.post(&room.coordinator, &extension, Some(past)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let later = json!({ "expiresAt": "2099-01-01T00:00:00Z", "reason": "Xin thêm thời gian học" });
    assert_eq!(app.post(&who.user, &extension, Some(later.clone())).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.post(&room.coordinator, &extension, Some(later)).await.0, StatusCode::OK);
    assert_eq!(app.post(&who.user, &start, Some(body)).await.0, StatusCode::CREATED);
}
