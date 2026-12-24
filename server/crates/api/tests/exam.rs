mod support;

use std::time::Duration;

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use support::{ORIGIN, TestApp, TestClass, TestUser};
use uuid::Uuid;

struct Exam {
    app: TestApp,
    class: TestClass,
    user: TestUser,
    enrollment: Uuid,
    id: Uuid,
}

/// Đề có câu một lựa chọn (1 điểm), câu nhiều lựa chọn (2 điểm) và tùy chọn một câu tự luận.
async fn setup(max_attempts: i32, written: bool) -> Exam {
    let app = TestApp::new().await;
    let (course_id, version_id) = app.draft_course().await;
    let user = app.user().await;
    let id: Uuid = sqlx::query_scalar(
        "insert into exams (version_id, title, duration_minutes, pass_percent, max_attempts)
         values ($1, 'Đề thử', 30, 60, $2) returning id",
    )
    .bind(version_id)
    .bind(max_attempts)
    .fetch_one(&app.pool)
    .await
    .expect("tạo đề");
    let mut questions = vec![("single", Some(json!(["a"])), 1), ("multiple", Some(json!(["a", "b"])), 2)];
    if written {
        questions.push(("written", None, 3));
    }
    for (position, (kind, key, points)) in (1..).zip(questions) {
        let question: Uuid = sqlx::query_scalar(
            "insert into questions (course_id, kind, topic, difficulty, prompt, options, answer_key)
             values ($1, $2::question_kind, 'chung', 1, $3, $4, $5) returning id",
        )
        .bind(course_id)
        .bind(kind)
        .bind(json!({ "text": "Câu hỏi" }))
        .bind(json!([{ "id": "a", "text": "A", "correct": true }, { "id": "b", "text": "B" }]))
        .bind(key)
        .fetch_one(&app.pool)
        .await
        .expect("tạo câu hỏi");
        sqlx::query("insert into exam_questions (exam_id, question_id, position, points) values ($1, $2, $3, $4)")
            .bind(id)
            .bind(question)
            .bind(position)
            .bind(points)
            .execute(&app.pool)
            .await
            .expect("gắn câu hỏi");
    }
    let class = app.publish_class(course_id, version_id).await;
    let enrollment = app.enroll(&class, &user).await;
    Exam { app, class, user, enrollment, id }
}

impl Exam {
    fn start_path(&self) -> String {
        format!("/api/exams/{}/attempts", self.id)
    }

    fn start_body(&self) -> Value {
        json!({ "enrollmentId": self.enrollment })
    }

    async fn start(&self) -> (StatusCode, Value) {
        self.app.post(&self.user, &self.start_path(), Some(self.start_body())).await
    }

    async fn save(&self, attempt: &Value, index: usize, revision: i32, value: &[&str]) -> (StatusCode, Value) {
        let path = answer_path(attempt, index);
        self.app.put(&self.user, &path, json!({ "revision": revision, "value": value })).await
    }

    async fn submit(&self, attempt: &Value) -> (StatusCode, Value) {
        self.app.post(&self.user, &format!("{}/submit", attempt_path(attempt)), None).await
    }

    /// Lùi giờ để lượt thi quá hạn một phút.
    async fn expire(&self) {
        sqlx::query(
            "update attempts set started_at = now() - interval '31 minutes', deadline_at = now() - interval '1 minute'
             where status = 'in_progress'",
        )
        .execute(&self.app.pool)
        .await
        .expect("lùi giờ");
    }
}

fn text(v: &Value) -> &str {
    v.as_str().expect("chuỗi")
}

fn attempt_path(attempt: &Value) -> String {
    format!("/api/attempts/{}", text(&attempt["id"]))
}

fn answer_path(attempt: &Value, index: usize) -> String {
    format!("{}/answers/{}", attempt_path(attempt), text(&attempt["questions"][index]["id"]))
}

#[tokio::test]
async fn take_exam_and_resubmit_returns_same_result() {
    let exam = setup(1, false).await;
    let (status, attempt) = exam.start().await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(attempt["status"], "in_progress");
    assert_eq!(attempt["questions"].as_array().map(Vec::len), Some(2));

    let (status, again) = exam.start().await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(again["id"], attempt["id"]);

    assert_eq!(exam.save(&attempt, 0, 1, &["a"]).await.0, StatusCode::OK);
    assert_eq!(exam.save(&attempt, 1, 1, &["b", "a"]).await.0, StatusCode::OK);
    let (status, loaded) = exam.app.get(&exam.user, &attempt_path(&attempt)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(loaded["questions"][1]["saved"], json!({ "revision": 1, "value": ["b", "a"] }));

    let (status, result) = exam.submit(&attempt).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(result["status"], "graded");
    assert_eq!((&result["score"], &result["maxScore"], &result["passed"]), (&json!(3), &json!(3), &json!(true)));
    assert_eq!(exam.submit(&attempt).await, (StatusCode::OK, result));

    let (status, problem) = exam.save(&attempt, 0, 2, &["b"]).await;
    assert_eq!((status, text(&problem["code"])), (StatusCode::CONFLICT, "attempt_closed"));
}

#[tokio::test]
async fn answer_key_never_leaves_the_server() {
    let exam = setup(1, false).await;
    let (_, started) = exam.start().await;
    let (_, loaded) = exam.app.get(&exam.user, &attempt_path(&started)).await;
    for body in [&started, &loaded] {
        let raw = body.to_string();
        assert!(!raw.contains("answer") && !raw.contains("correct"), "lộ đáp án: {raw}");
    }
    let (_, result) = exam.submit(&started).await;
    assert!(!result.to_string().contains("answer"));
}

#[tokio::test]
async fn other_users_get_404() {
    let exam = setup(1, false).await;
    let (_, attempt) = exam.start().await;
    let stranger = exam.app.user().await;
    let app = &exam.app;
    assert_eq!(app.post(&stranger, &exam.start_path(), Some(exam.start_body())).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.get(&stranger, &attempt_path(&attempt)).await.0, StatusCode::NOT_FOUND);
    let body = json!({ "revision": 1, "value": ["a"] });
    assert_eq!(app.put(&stranger, &answer_path(&attempt, 0), body).await.0, StatusCode::NOT_FOUND);
    let submit = format!("{}/submit", attempt_path(&attempt));
    assert_eq!(app.post(&stranger, &submit, None).await.0, StatusCode::NOT_FOUND);

    // Đề của khóa khác với ghi danh của chính mình cũng là 404.
    let other = app.class().await;
    let enrollment = app.enroll(&other, &exam.user).await;
    let body = json!({ "enrollmentId": enrollment });
    assert_ne!(other.version_id, exam.class.version_id);
    assert_eq!(app.post(&exam.user, &exam.start_path(), Some(body)).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn concurrent_starts_create_one_attempt() {
    let exam = setup(3, false).await;
    let results = tokio::join!(exam.start(), exam.start(), exam.start(), exam.start(), exam.start(), exam.start());
    let results = [results.0, results.1, results.2, results.3, results.4, results.5];
    assert_eq!(results.iter().filter(|r| r.0 == StatusCode::CREATED).count(), 1);
    assert!(results.iter().all(|r| r.0.is_success() && r.1["id"] == results[0].1["id"]));
}

#[tokio::test]
async fn old_revision_does_not_overwrite() {
    let exam = setup(1, false).await;
    let (_, attempt) = exam.start().await;
    exam.save(&attempt, 0, 5, &["a"]).await;
    for revision in [5, 4] {
        let (status, saved) = exam.save(&attempt, 0, revision, &["b"]).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!((&saved["accepted"], &saved["revision"]), (&json!(false), &json!(5)));
    }
    let (_, loaded) = exam.app.get(&exam.user, &attempt_path(&attempt)).await;
    assert_eq!(loaded["questions"][0]["saved"]["value"], json!(["a"]));
}

#[tokio::test]
async fn invalid_input_is_422() {
    let exam = setup(1, false).await;
    let (status, problem) = exam.app.post(&exam.user, &exam.start_path(), Some(json!({ "enrollmentId": "x" }))).await;
    assert_eq!((status, text(&problem["code"])), (StatusCode::UNPROCESSABLE_ENTITY, "invalid"));

    let (_, attempt) = exam.start().await;
    let path = answer_path(&attempt, 0);
    for body in [
        json!({ "revision": 0, "value": ["a"] }),
        json!({ "revision": 1, "value": vec!["a"; 21] }),
        json!({ "revision": 1, "value": ["x".repeat(10_001)] }),
        json!({ "revision": 1, "value": ["\u{0}"] }),
        json!({ "revision": 1, "value": ["a"], "points": 100 }),
    ] {
        assert_eq!(exam.app.put(&exam.user, &path, body).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    }
}

#[tokio::test]
async fn writes_require_app_origin_and_session() {
    let exam = setup(1, false).await;
    let path = exam.start_path();
    let cookie = Some(exam.user.cookie.as_str());
    for origin in [None, Some("https://evil.test"), Some("https://app.test.evil.test")] {
        let (status, problem) = exam.app.send(Method::POST, &path, cookie, origin, Some(exam.start_body())).await;
        assert_eq!((status, text(&problem["code"])), (StatusCode::FORBIDDEN, "forbidden"));
    }
    let (_, attempt) = exam.start().await;
    let body = json!({ "revision": 1, "value": ["a"] });
    let (status, _) = exam.app.send(Method::PUT, &answer_path(&attempt, 0), cookie, None, Some(body.clone())).await;
    assert_eq!(status, StatusCode::FORBIDDEN);

    let app = &exam.app;
    let requests = [
        (Method::POST, path, Some(exam.start_body())),
        (Method::GET, attempt_path(&attempt), None),
        (Method::PUT, answer_path(&attempt, 0), Some(body)),
        (Method::POST, format!("{}/submit", attempt_path(&attempt)), None),
    ];
    for (method, path, body) in requests {
        let (status, problem) = app.send(method, &path, None, Some(ORIGIN), body).await;
        assert_eq!((status, text(&problem["code"])), (StatusCode::UNAUTHORIZED, "unauthenticated"));
    }
}

#[tokio::test]
async fn no_attempts_left_is_409() {
    let exam = setup(1, false).await;
    let (_, attempt) = exam.start().await;
    exam.submit(&attempt).await;
    let (status, problem) = exam.start().await;
    assert_eq!((status, text(&problem["code"])), (StatusCode::CONFLICT, "no_attempts_left"));
}

#[tokio::test]
async fn starting_after_deadline_submits_the_old_attempt_first() {
    let exam = setup(2, false).await;
    let (_, first) = exam.start().await;
    exam.expire().await;
    let (status, second) = exam.start().await;
    assert_eq!(status, StatusCode::CREATED);
    assert_ne!(second["id"], first["id"]);

    exam.expire().await;
    assert_eq!(exam.start().await.0, StatusCode::CONFLICT);
    // Hết lượt vẫn phải giữ việc nộp lượt quá hạn.
    let open: i64 = sqlx::query_scalar("select count(*) from attempts where status = 'in_progress' or not auto_submitted")
        .fetch_one(&exam.app.pool)
        .await
        .expect("đếm lượt");
    assert_eq!(open, 0);
}

#[tokio::test]
async fn background_task_submits_expired_attempts() {
    let exam = setup(1, false).await;
    let (_, attempt) = exam.start().await;
    exam.save(&attempt, 0, 1, &["a"]).await;
    exam.expire().await;
    let (status, problem) = exam.save(&attempt, 1, 1, &["a", "b"]).await;
    assert_eq!((status, text(&problem["code"])), (StatusCode::CONFLICT, "deadline_passed"));

    let task = lms_api::spawn_background(exam.app.state.clone());
    let mut row = (String::new(), false, None::<i32>);
    for _ in 0..50 {
        row = sqlx::query_as("select status::text, auto_submitted, score from attempts")
            .fetch_one(&exam.app.pool)
            .await
            .expect("đọc lượt");
        if row.0 != "in_progress" {
            break;
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    task.abort();
    assert_eq!(row, ("graded".to_owned(), true, Some(1)));

    let (status, result) = exam.submit(&attempt).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!((&result["score"], &result["passed"]), (&json!(1), &json!(false)));
}

#[tokio::test]
async fn late_submit_grades_only_saved_answers() {
    let exam = setup(1, false).await;
    let (_, attempt) = exam.start().await;
    exam.save(&attempt, 1, 1, &["a", "b"]).await;
    exam.expire().await;
    let (status, result) = exam.submit(&attempt).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!((&result["status"], &result["score"]), (&json!("graded"), &json!(2)));
}

#[tokio::test]
async fn written_question_waits_for_grading() {
    let exam = setup(1, true).await;
    let (_, attempt) = exam.start().await;
    exam.save(&attempt, 0, 1, &["a"]).await;
    exam.save(&attempt, 2, 1, &["Bài viết"]).await;
    let (status, result) = exam.submit(&attempt).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(result["status"], "submitted");
    assert_eq!((&result["score"], &result["passed"], &result["maxScore"]), (&Value::Null, &Value::Null, &json!(6)));
}
