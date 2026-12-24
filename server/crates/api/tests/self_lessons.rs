//! Học bài tự soạn: không lộ đáp án, máy chủ quyết định hoàn thành.
mod support;

use axum::http::StatusCode;
use serde_json::{Value, json};
use support::{TestApp, TestClass, TestUser, classroom::staff};
use uuid::Uuid;

struct Lesson {
    app: TestApp,
    class: TestClass,
    learner: TestUser,
    path: String,
}

fn blocks() -> Value {
    json!([
        { "id": "q", "type": "quiz", "data": { "prompt": "?", "multiple": false, "mustPass": true, "explanation": "GIAI-THICH",
            "options": [{ "id": "a", "text": "A", "correct": false }, { "id": "b", "text": "B", "correct": true }] } },
        { "id": "s", "type": "scenario", "data": { "situation": "x", "question": "?", "choices": [
            { "id": "a", "text": "A", "feedback": "PHAN-HOI-A", "best": false },
            { "id": "b", "text": "B", "feedback": "PHAN-HOI-B", "best": true }] } }
    ])
}

async fn setup() -> Lesson {
    let app = TestApp::new().await;
    let (course, version) = app.draft_course().await;
    let lesson: Uuid = sqlx::query_scalar(
        "insert into lessons (version_id, chapter, position, title, blocks) values ($1, 'C', 1, 'Bài', $2) returning id",
    )
    .bind(version)
    .bind(blocks())
    .fetch_one(&app.pool)
    .await
    .expect("bài");
    sqlx::query("insert into criteria (version_id, position, label, kind) values ($1, 1, 'Bài học', 'lessons')")
        .bind(version)
        .execute(&app.pool)
        .await
        .expect("điều kiện");
    let class = app.publish_class(course, version).await;
    let learner = app.user().await;
    let enrollment = app.enroll(&class, &learner).await;
    let path = format!("/api/enrollments/{enrollment}/lessons/{lesson}");
    Lesson { app, class, learner, path }
}

impl Lesson {
    async fn answer(&self, block: &str, choice: &str) -> (StatusCode, Value) {
        let body = json!({ "blockId": block, "choice": [choice] });
        self.app.post(&self.learner, &format!("{}/answers", self.path), Some(body)).await
    }

    async fn complete(&self) -> (StatusCode, Value) {
        self.app.post(&self.learner, &format!("{}/completion", self.path), None).await
    }
}

fn hidden(view: &Value) {
    let shown = view.to_string();
    for secret in ["correct\"", "best", "GIAI-THICH", "PHAN-HOI"] {
        assert!(!shown.contains(secret), "lộ {secret}");
    }
}

#[tokio::test]
async fn answers_stay_hidden_until_they_are_earned() {
    let l = setup().await;
    let (status, view) = l.app.get(&l.learner, &l.path).await;
    assert_eq!(status, StatusCode::OK);
    hidden(&view);
    let (_, problem) = l.answer("q", "z").await;
    hidden(&problem);
    let (status, first) = l.answer("q", "a").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!((first["correct"].as_bool(), &first["explanation"]), (Some(false), &Value::Null));
    assert_eq!(l.answer("q", "a").await.1["explanation"], "GIAI-THICH");
    let (_, right) = l.answer("q", "b").await;
    assert_eq!((right["correct"].as_bool(), right["tries"].as_u64()), (Some(true), Some(3)));
    // Đã đúng thì gửi lại trả kết quả cũ.
    assert_eq!(l.answer("q", "a").await.1, right);
    assert_eq!(l.answer("s", "a").await.1["feedback"], "PHAN-HOI-A");
    let (_, view) = l.app.get(&l.learner, &l.path).await;
    assert!(!view.to_string().contains("PHAN-HOI-B"));
}

#[tokio::test]
async fn completion_needs_every_answer_and_meets_the_lessons_criterion() {
    let l = setup().await;
    let (status, problem) = l.complete().await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(problem["fields"]["blocks.q"].is_string() && problem["fields"]["blocks.s"].is_string());
    l.answer("s", "a").await;
    l.answer("q", "a").await;
    assert_eq!(l.complete().await.0, StatusCode::UNPROCESSABLE_ENTITY);
    l.answer("q", "b").await;
    let (status, done) = l.complete().await;
    assert_eq!(status, StatusCode::OK);
    l.answer("s", "b").await;
    assert_eq!(l.complete().await.1, done);
    let met: i64 = sqlx::query_scalar("select count(*) from evidence where status = 'met'")
        .fetch_one(&l.app.pool)
        .await
        .expect("bằng chứng");
    assert_eq!(met, 1);
}

#[tokio::test]
async fn others_find_nothing_and_a_cancelled_class_is_closed() {
    let l = setup().await;
    let other = l.app.user().await;
    assert_eq!(l.app.get(&other, &l.path).await.0, StatusCode::NOT_FOUND);
    let body = json!({ "blockId": "q", "choice": ["b"] });
    assert_eq!(l.app.post(&other, &format!("{}/answers", l.path), Some(body)).await.0, StatusCode::NOT_FOUND);
    assert_eq!(l.app.put(&other, &format!("{}/position", l.path), json!({ "blockId": "q" })).await.0, StatusCode::NOT_FOUND);
    assert_eq!(l.app.post(&other, &format!("{}/completion", l.path), None).await.0, StatusCode::NOT_FOUND);
    sqlx::query("update classes set cancelled_at = now(), cancel_reason = 'Hủy để thử lớp đã hủy' where id = $1")
        .bind(l.class.class_id)
        .execute(&l.app.pool)
        .await
        .expect("hủy lớp");
    let (status, problem) = l.app.get(&l.learner, &l.path).await;
    assert_eq!((status, problem["code"].as_str()), (StatusCode::CONFLICT, Some("class_cancelled")));
}

#[tokio::test]
async fn a_used_question_cannot_change() {
    let app = TestApp::new().await;
    let owner = staff(&app, "course_owner").await;
    let body = json!({ "code": "DE-01", "title": "Khóa có đề" });
    let (_, course) = app.post(&owner, "/api/courses", Some(body)).await;
    let (id, version) = (course["id"].as_str().expect("khóa"), course["openVersionId"].as_str().expect("bản"));
    let mut question = json!({ "kind": "single", "topic": "Chung", "difficulty": 1, "text": "Hỏi?",
        "options": [{ "id": "a", "text": "A" }, { "id": "b", "text": "B" }], "answer": ["a"], "explanation": "" });
    let (status, created) = app.post(&owner, &format!("/api/courses/{id}/questions"), Some(question.clone())).await;
    assert_eq!(status, StatusCode::CREATED);
    let exam = json!({ "title": "Đề", "durationMinutes": 30, "passPercent": 50, "maxAttempts": 1,
        "questions": [{ "id": created["id"], "points": 1 }] });
    let (status, exam) = app.post(&owner, &format!("/api/course-versions/{version}/exams"), Some(exam)).await;
    assert_eq!((status, exam["questions"][0]["usedIn"].as_i64()), (StatusCode::CREATED, Some(1)));
    sqlx::query("update course_versions set status = 'published', published_at = now()")
        .execute(&app.pool)
        .await
        .expect("xuất bản");
    let path = format!("/api/questions/{}", created["id"].as_str().expect("câu"));
    question["rowVersion"] = created["rowVersion"].clone();
    question["text"] = json!("Hỏi khác?");
    let (status, problem) = app.put(&owner, &path, question).await;
    assert_eq!((status, problem["code"].as_str()), (StatusCode::CONFLICT, Some("question_locked")));
    let (_, list) = app.get(&owner, &format!("/api/courses/{id}/questions")).await;
    assert_eq!((list["items"][0]["locked"].as_bool(), &list["topics"]), (Some(true), &json!(["Chung"])));
}
