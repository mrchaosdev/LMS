//! Lớp đủ người phụ trách, buổi học, bài SCORM, đề thi và ba điều kiện.
use axum::http::StatusCode;
use serde_json::{Value, json};
use uuid::Uuid;

use super::{TestApp, TestUser};

pub struct Classroom {
    pub class_id: Uuid,
    pub version_id: Uuid,
    pub session_id: Uuid,
    pub lesson_id: Uuid,
    pub exam_id: Uuid,
    pub choice_id: Uuid,
    pub written_id: Option<Uuid>,
    pub attendance: Uuid,
    pub practical: Uuid,
    pub exam: Uuid,
    pub coordinator: TestUser,
    pub instructor: TestUser,
}

impl Classroom {
    pub fn path(&self, tail: &str) -> String {
        format!("/api/classes/{}{tail}", self.class_id)
    }
}

pub struct Learner {
    pub user: TestUser,
    pub enrollment: Uuid,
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

/// Người có vai trò nội bộ, phiên đã qua mã 6 số.
pub async fn staff(app: &TestApp, role: &str) -> TestUser {
    let user = app.user().await;
    sqlx::query("insert into memberships (user_id, role) values ($1, $2::role_kind)")
        .bind(user.id)
        .bind(role)
        .execute(&app.pool)
        .await
        .expect("cấp vai trò");
    run(app, "update sessions set mfa_at = now() where user_id = $1", &[user.id]).await;
    user
}

/// `written`: đề có thêm một câu tự luận.
pub async fn classroom(app: &TestApp, written: bool) -> Classroom {
    let coordinator = staff(app, "coordinator").await;
    let instructor = staff(app, "instructor").await;
    let base = app.class().await;
    let course = base.course_id;
    let version = id(app, "insert into course_versions (course_id, number) values ($1, 2) returning id", &[course]).await;
    let package = id(
        app,
        "insert into scorm_packages (sha256, title, storage_prefix, launch_href, unpacked_bytes, uploaded_by)
         values (sha256(convert_to($1::text, 'UTF8')), 'Gói', $1::text, 'index.html', 1, $1) returning id",
        &[coordinator.id],
    )
    .await;
    let lesson_id = id(
        app,
        "insert into lessons (version_id, chapter, position, title, scorm_package_id)
         values ($1, 'C', 1, 'Bài', $2) returning id",
        &[version, package],
    )
    .await;
    let exam_id = id(
        app,
        "insert into exams (version_id, title, duration_minutes, pass_percent, max_attempts)
         values ($1, 'Đề', 30, 50, 2) returning id",
        &[version],
    )
    .await;
    let choice_id = id(
        app,
        "insert into questions (course_id, kind, topic, difficulty, prompt, options, answer_key)
         values ($1, 'single', 'chung', 1, '{}', '[]', '[\"a\"]') returning id",
        &[course],
    )
    .await;
    let link = "insert into exam_questions (exam_id, question_id, position, points)
                select $1, $2, count(*) + 1, 5 from exam_questions where exam_id = $1";
    run(app, link, &[exam_id, choice_id]).await;
    let mut written_id = None;
    if written {
        let question = id(
            app,
            "insert into questions (course_id, kind, topic, difficulty, prompt)
             values ($1, 'written', 'chung', 1, '{}') returning id",
            &[course],
        )
        .await;
        run(app, link, &[exam_id, question]).await;
        written_id = Some(question);
    }
    let attendance = id(
        app,
        "insert into criteria (version_id, position, label, kind) values ($1, 1, 'Chuyên cần', 'attendance') returning id",
        &[version],
    )
    .await;
    let practical = id(
        app,
        "insert into criteria (version_id, position, label, kind) values ($1, 2, 'Thực hành', 'practical') returning id",
        &[version],
    )
    .await;
    let exam = id(
        app,
        "insert into criteria (version_id, position, label, kind, config)
         values ($1, 3, 'Thi', 'exam', jsonb_build_object('examId', $2::text)) returning id",
        &[version, exam_id],
    )
    .await;
    run(app, "update course_versions set status = 'published', published_at = now() where id = $1", &[version]).await;
    let class_id = id(
        app,
        "insert into classes (version_id, code, title, capacity, starts_on, ends_on)
         values ($1, $1::text, 'Lớp', 30, current_date, current_date + 7) returning id",
        &[version],
    )
    .await;
    run(
        app,
        "insert into class_staff (class_id, user_id, role) values ($1, $2, 'coordinator'), ($1, $3, 'instructor')",
        &[class_id, coordinator.id, instructor.id],
    )
    .await;
    let session_id = id(
        app,
        "insert into class_sessions (class_id, starts_at, ends_at) values ($1, now(), now() + interval '1 hour')
         returning id",
        &[class_id],
    )
    .await;
    Classroom {
        class_id, version_id: version, session_id, lesson_id, exam_id, choice_id, written_id,
        attendance, practical, exam, coordinator, instructor,
    }
}

pub async fn learner(app: &TestApp, room: &Classroom) -> Learner {
    let user = app.user().await;
    let enrollment =
        id(app, "insert into enrollments (class_id, user_id) values ($1, $2) returning id", &[room.class_id, user.id]).await;
    Learner { user, enrollment }
}

/// Điểm danh có mặt và ghi thực hành đạt.
pub async fn attend_and_practise(app: &TestApp, room: &Classroom, who: &Learner) {
    let attendance = room.path(&format!("/sessions/{}/attendance", room.session_id));
    let body = json!({ "entries": [{ "enrollmentId": who.enrollment, "present": true }] });
    assert_eq!(app.put(&room.instructor, &attendance, body).await.0, StatusCode::NO_CONTENT);
    let evidence = format!("/api/enrollments/{}/evidence", who.enrollment);
    let body = json!({ "criterionId": room.practical, "status": "met" });
    assert_eq!(app.post(&room.instructor, &evidence, Some(body)).await.0, StatusCode::OK);
}

/// Học viên làm đúng câu trắc nghiệm, viết câu tự luận nếu có, rồi nộp.
pub async fn take_exam(app: &TestApp, room: &Classroom, who: &Learner) -> Value {
    let start = format!("/api/exams/{}/attempts", room.exam_id);
    let body = json!({ "enrollmentId": who.enrollment });
    let (status, attempt) = app.post(&who.user, &start, Some(body)).await;
    assert_eq!(status, StatusCode::CREATED);
    let path = format!("/api/attempts/{}", attempt["id"].as_str().expect("lượt thi"));
    for (question, value) in [(Some(room.choice_id), "a"), (room.written_id, "bài viết")] {
        let Some(question) = question else { continue };
        let answer = json!({ "revision": 1, "value": [value] });
        assert_eq!(app.put(&who.user, &format!("{path}/answers/{question}"), answer).await.0, StatusCode::OK);
    }
    let (status, result) = app.post(&who.user, &format!("{path}/submit"), None).await;
    assert_eq!(status, StatusCode::OK);
    result
}

/// Người đủ cả ba điều kiện.
pub async fn ready_learner(app: &TestApp, room: &Classroom) -> Learner {
    let who = learner(app, room).await;
    attend_and_practise(app, room, &who).await;
    take_exam(app, room, &who).await;
    who
}

/// Thân `releaseResults` cho đúng những người này.
pub fn release_of(learners: &[&Learner]) -> Value {
    json!({ "enrollmentIds": learners.iter().map(|l| l.enrollment).collect::<Vec<_>>() })
}

pub async fn count(app: &TestApp, sql: &'static str) -> i64 {
    sqlx::query_scalar(sql).fetch_one(&app.pool).await.expect(sql)
}
