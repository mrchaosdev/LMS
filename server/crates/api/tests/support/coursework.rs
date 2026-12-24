//! Lớp có video, bài nộp có nhận xét chéo, đề rút ngẫu nhiên, một giảng viên và một điều phối viên.
use axum::http::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

use super::{TestApp, TestUser, classroom::{Learner, staff}};

pub struct Coursework {
    pub course_id: Uuid,
    pub version_id: Uuid,
    pub class_id: Uuid,
    pub lesson_id: Uuid,
    pub exam_id: Uuid,
    pub assignment_id: Uuid,
    pub criterion_id: Uuid,
    pub coordinator: TestUser,
    pub instructor: TestUser,
}

async fn id(app: &TestApp, sql: &'static str, binds: &[Uuid]) -> Uuid {
    let mut query = sqlx::query_scalar(sql);
    for value in binds {
        query = query.bind(*value);
    }
    query.fetch_one(&app.pool).await.expect(sql)
}

async fn run(app: &TestApp, sql: &'static str, binds: &[Uuid]) {
    let mut query = sqlx::query(sql);
    for value in binds {
        query = query.bind(*value);
    }
    query.execute(&app.pool).await.expect(sql);
}

pub async fn coursework(app: &TestApp) -> Coursework {
    let coordinator = staff(app, "coordinator").await;
    let instructor = staff(app, "instructor").await;
    let (course_id, version_id) = app.draft_course().await;
    let blocks = json!([{ "id": "vid", "type": "video", "data": {
        "assetId": null, "title": "V", "captionsId": null, "transcript": "", "durationSeconds": 100, "minPercent": 80,
        "cues": [{ "id": "cue", "at": 5, "prompt": "?", "multiple": false, "explanation": "vì",
            "options": [{ "id": "a", "text": "A", "correct": true }, { "id": "b", "text": "B", "correct": false }] }] } }]);
    let lesson_id: Uuid = sqlx::query_scalar(
        "insert into lessons (version_id, chapter, position, title, blocks) values ($1, 'C', 1, 'Bài', $2) returning id",
    )
    .bind(version_id)
    .bind(blocks)
    .fetch_one(&app.pool)
    .await
    .expect("bài");
    for n in 0..4 {
        sqlx::query(
            "insert into questions (course_id, kind, topic, difficulty, prompt, options, answer_key)
             values ($1, 'single', 'an toàn', 1, $2, '[]', '[\"a\"]')",
        )
        .bind(course_id)
        .bind(json!({ "text": format!("Câu {n}") }))
        .execute(&app.pool)
        .await
        .expect("câu hỏi");
    }
    let exam_id = id(
        app,
        "insert into exams (version_id, title, duration_minutes, pass_percent, max_attempts)
         values ($1, 'Đề', 30, 50, 3) returning id",
        &[version_id],
    )
    .await;
    run(
        app,
        "insert into exam_draws (exam_id, position, topic, count, points) values ($1, 1, 'an toàn', 3, 2)",
        &[exam_id],
    )
    .await;
    let assignment_id: Uuid = sqlx::query_scalar(
        "insert into assignments (version_id, title, rubric, pass_percent, max_submissions, peer_reviews)
         values ($1, 'Bài nộp', $2, 70, 3, 1) returning id",
    )
    .bind(version_id)
    .bind(json!([{ "id": "r1", "label": "Đúng", "maxPoints": 10, "hint": "" }]))
    .fetch_one(&app.pool)
    .await
    .expect("đề bài nộp");
    let criterion_id = id(
        app,
        "insert into criteria (version_id, position, label, kind, config)
         values ($1, 1, 'Nộp bài', 'assignment', jsonb_build_object('assignmentId', $2::text)) returning id",
        &[version_id, assignment_id],
    )
    .await;
    let class_id = app.publish_class(course_id, version_id).await.class_id;
    run(
        app,
        "insert into class_staff (class_id, user_id, role) values ($1, $2, 'coordinator'), ($1, $3, 'instructor')",
        &[class_id, coordinator.id, instructor.id],
    )
    .await;
    Coursework {
        course_id, version_id, class_id, lesson_id, exam_id, assignment_id, criterion_id, coordinator, instructor,
    }
}

pub async fn join(app: &TestApp, work: &Coursework) -> Learner {
    let user = app.user().await;
    let enrollment = app.enroll_in(work.class_id, user.id).await;
    Learner { user, enrollment }
}

/// Viết và nộp một bài; trả mã lần nộp.
pub async fn submit(app: &TestApp, work: &Coursework, who: &Learner) -> String {
    let start = format!("/api/enrollments/{}/assignments/{}/submissions", who.enrollment, work.assignment_id);
    let (status, draft) = app.post(&who.user, &start, None).await;
    assert_eq!(status, StatusCode::CREATED);
    let path = format!("/api/submissions/{}", draft["id"].as_str().expect("lần nộp"));
    let body = json!({ "rowVersion": draft["rowVersion"], "body": "Bài làm" });
    assert_eq!(app.put(&who.user, &path, body).await.0, StatusCode::OK);
    let (status, sent) = app.post(&who.user, &format!("{path}/submission"), None).await;
    assert_eq!((status, sent["state"].as_str()), (StatusCode::OK, Some("submitted")));
    draft["id"].as_str().expect("lần nộp").to_owned()
}

pub async fn grade(app: &TestApp, work: &Coursework, submission: &str, points: i32) -> (StatusCode, Value) {
    let body = json!({ "outcome": "grade", "scores": { "r1": points }, "feedback": "nhận xét" });
    app.post(&work.instructor, &format!("/api/submissions/{submission}/grade"), Some(body)).await
}
