//! Lượt thi và bài SCORM của người khác trả 404.
use axum::http::StatusCode;
use serde_json::json;
use uuid::Uuid;

use super::support::TestApp;

#[tokio::test]
async fn someone_elses_exam_is_not_found() {
    let app = TestApp::new().await;
    let (course_id, version_id) = app.draft_course().await;
    let (owner, other) = (app.user().await, app.user().await);
    let exam: Uuid = sqlx::query_scalar(
        "insert into exams (version_id, title, duration_minutes, pass_percent) values ($1, 'Đề', 30, 60) returning id",
    )
    .bind(version_id)
    .fetch_one(&app.pool)
    .await
    .expect("tạo đề");
    let question: Uuid = sqlx::query_scalar(
        "insert into questions (course_id, kind, topic, difficulty, prompt, options, answer_key)
         values ($1, 'single', 'chung', 1, '{}', '[]', '[\"a\"]') returning id",
    )
    .bind(course_id)
    .fetch_one(&app.pool)
    .await
    .expect("tạo câu hỏi");
    sqlx::query("insert into exam_questions (exam_id, question_id, position, points) values ($1, $2, 1, 1)")
        .bind(exam)
        .bind(question)
        .execute(&app.pool)
        .await
        .expect("gắn câu hỏi");
    let class = app.publish_class(course_id, version_id).await;
    let enrollment = app.enroll(&class, &owner).await;

    let start = format!("/api/exams/{exam}/attempts");
    let body = json!({ "enrollmentId": enrollment });
    assert_eq!(app.post(&other, &start, Some(body.clone())).await.0, StatusCode::NOT_FOUND);
    let (_, attempt) = app.post(&owner, &start, Some(body)).await;
    let path = format!("/api/attempts/{}", attempt["id"].as_str().expect("lượt thi"));
    assert_eq!(app.get(&owner, &path).await.0, StatusCode::OK);
    assert_eq!(app.get(&other, &path).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.post(&other, &format!("{path}/submit"), None).await.0, StatusCode::NOT_FOUND);
    let answer = json!({ "revision": 1, "value": ["a"] });
    assert_eq!(app.put(&other, &format!("{path}/answers/{question}"), answer).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn someone_elses_scorm_lesson_is_not_found() {
    let app = TestApp::new().await;
    let (owner, other) = (app.user().await, app.user().await);
    let mut class = app.class().await;
    // Phiên bản đã xuất bản không thêm bài được: tạo bản nháp, thêm bài rồi mới xuất bản.
    let version: Uuid = sqlx::query_scalar("insert into course_versions (course_id, number) values ($1, 2) returning id")
        .bind(class.course_id)
        .fetch_one(&app.pool)
        .await
        .expect("bản nháp");
    let package: Uuid = sqlx::query_scalar(
        "insert into scorm_packages (sha256, title, storage_prefix, launch_href, unpacked_bytes, uploaded_by)
         values (sha256('goi'), 'Gói', 'goi1', 'index.html', 1, $1) returning id",
    )
    .bind(owner.id)
    .fetch_one(&app.pool)
    .await
    .expect("gói");
    let lesson: Uuid = sqlx::query_scalar(
        "insert into lessons (version_id, chapter, position, title, scorm_package_id)
         values ($1, 'C', 1, 'Bài', $2) returning id",
    )
    .bind(version)
    .bind(package)
    .fetch_one(&app.pool)
    .await
    .expect("bài");
    sqlx::query("update course_versions set status = 'published', published_at = now() where id = $1")
        .bind(version)
        .execute(&app.pool)
        .await
        .expect("xuất bản");
    class.class_id = sqlx::query_scalar(
        "insert into classes (version_id, code, title, capacity, starts_on, ends_on)
         values ($1, 'SCORM-1', 'Lớp', 10, current_date, current_date) returning id",
    )
    .bind(version)
    .fetch_one(&app.pool)
    .await
    .expect("lớp");
    let enrollment = app.enroll(&class, &owner).await;

    let path = format!("/api/enrollments/{enrollment}/lessons/{lesson}/scorm");
    assert_eq!(app.get(&owner, &path).await.0, StatusCode::OK);
    assert_eq!(app.get(&other, &path).await.0, StatusCode::NOT_FOUND);
    let state = json!({ "sequence": 1, "lessonStatus": "completed", "lessonLocation": "", "suspendData": "",
                        "practiceScore": null, "totalSeconds": 1 });
    assert_eq!(app.put(&other, &path, state).await.0, StatusCode::NOT_FOUND);
}
