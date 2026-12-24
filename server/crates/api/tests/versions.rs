//! Soạn, duyệt, xuất bản.
mod support;

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use support::{ORIGIN, TestApp, TestUser, classroom::staff};
use uuid::Uuid;

struct Course {
    app: TestApp,
    owner: TestUser,
    reviewer: TestUser,
    course: String,
    version: String,
    lesson: String,
}

fn text(value: &Value) -> String {
    value.as_str().expect("chuỗi").to_owned()
}

fn paragraph(words: &str) -> Value {
    json!([{ "id": "b1", "type": "text", "data": { "doc": { "type": "doc", "content":
        [{ "type": "paragraph", "content": [{ "type": "text", "text": words }] }] } } }])
}

fn lesson_body(row_version: i64, words: &str) -> Value {
    json!({ "rowVersion": row_version, "title": "Bài 1", "required": true, "minutes": 10, "blocks": paragraph(words) })
}

/// Khóa có một bài và một điều kiện, đủ để gửi duyệt.
async fn draft() -> Course {
    let app = TestApp::new().await;
    let owner = staff(&app, "course_owner").await;
    let reviewer = staff(&app, "course_owner").await;
    let body = json!({ "code": "AT-01", "title": "An toàn" });
    let (status, course) = app.post(&owner, "/api/courses", Some(body)).await;
    assert_eq!(status, StatusCode::CREATED);
    let (course_id, version) = (text(&course["id"]), text(&course["openVersionId"]));
    sqlx::query("update courses set hours = 4").execute(&app.pool).await.expect("số giờ");
    let body = json!({ "chapter": "Chương 1", "title": "Bài 1" });
    let (status, lesson) = app.post(&owner, &format!("/api/course-versions/{version}/lessons"), Some(body)).await;
    assert_eq!(status, StatusCode::CREATED);
    let lesson = text(&lesson["id"]);
    assert_eq!(app.put(&owner, &format!("/api/lessons/{lesson}"), lesson_body(1, "Một")).await.0, StatusCode::OK);
    let c = Course { app, owner, reviewer, course: course_id, version, lesson };
    let detail = c.detail(&c.owner).await;
    let body = json!({ "rowVersion": detail["rowVersion"], "items": [{ "label": "Thực hành", "kind": "practical", "required": true }] });
    assert_eq!(c.app.put(&c.owner, &c.path("/criteria"), body).await.0, StatusCode::OK);
    c
}

impl Course {
    fn path(&self, tail: &str) -> String {
        format!("/api/course-versions/{}{tail}", self.version)
    }

    async fn detail(&self, user: &TestUser) -> Value {
        let (status, detail) = self.app.get(user, &self.path("")).await;
        assert_eq!(status, StatusCode::OK);
        detail
    }

    async fn submit(&self, user: &TestUser) {
        let body = json!({ "changes": "Bản đầu" });
        let (status, detail) = self.app.post(user, &self.path("/submission"), Some(body)).await;
        assert_eq!(status, StatusCode::OK, "{detail}");
    }

    async fn publish(&self, user: &TestUser) -> (StatusCode, Value) {
        self.app.post(user, &self.path("/review"), Some(json!({ "decision": "publish" }))).await
    }

    async fn delete(&self, user: &TestUser, path: &str) -> StatusCode {
        self.app.send(Method::DELETE, path, Some(&user.cookie), Some(ORIGIN), None).await.0
    }
}

#[tokio::test]
async fn publishing_a_new_version_leaves_running_classes_alone() {
    let mut c = draft().await;
    c.submit(&c.owner).await;
    assert_eq!(c.publish(&c.reviewer).await.0, StatusCode::OK);
    let first: Uuid = c.version.parse().expect("mã bản");
    let class: Uuid = sqlx::query_scalar(
        "insert into classes (version_id, code, title, capacity, starts_on, ends_on)
         values ($1, 'L-1', 'Lớp', 10, current_date, current_date + 7) returning id",
    )
    .bind(first)
    .fetch_one(&c.app.pool)
    .await
    .expect("lớp");
    let old_lesson = c.lesson.clone();

    let (status, next) = c.app.post(&c.owner, &format!("/api/courses/{}/draft", c.course), None).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(next["basedOn"], 1);
    c.version = text(&next["id"]);
    c.lesson = text(&next["chapters"][0]["lessons"][0]["id"]);
    let path = format!("/api/lessons/{}", c.lesson);
    assert_eq!(c.app.put(&c.owner, &path, lesson_body(1, "Hai")).await.0, StatusCode::OK);
    let (_, changes) = c.app.get(&c.owner, &c.path("/changes")).await;
    assert_eq!(changes["lessons"][0]["fields"], json!(["content"]));
    c.submit(&c.owner).await;
    assert_eq!(c.publish(&c.reviewer).await.0, StatusCode::OK);

    let (_, old) = c.app.get(&c.owner, &format!("/api/lessons/{old_lesson}")).await;
    assert_eq!(old["blocks"], paragraph("Một"));
    let held: Uuid = sqlx::query_scalar("select version_id from classes where id = $1")
        .bind(class)
        .fetch_one(&c.app.pool)
        .await
        .expect("lớp");
    assert_eq!(held, first);
}

#[tokio::test]
async fn the_second_editor_gets_a_conflict_and_nothing_is_lost() {
    let c = draft().await;
    let path = format!("/api/lessons/{}", c.lesson);
    assert_eq!(c.app.put(&c.owner, &path, lesson_body(2, "Người trước")).await.0, StatusCode::OK);
    let (status, problem) = c.app.put(&c.owner, &path, lesson_body(2, "Người sau")).await;
    assert_eq!((status, problem["code"].as_str()), (StatusCode::CONFLICT, Some("conflict")));
    let (_, lesson) = c.app.get(&c.owner, &path).await;
    assert_eq!(lesson["blocks"], paragraph("Người trước"));
    assert_eq!(lesson["rowVersion"], 3);
}

#[tokio::test]
async fn a_version_waiting_for_review_cannot_change() {
    let c = draft().await;
    c.submit(&c.owner).await;
    let lesson = format!("/api/lessons/{}", c.lesson);
    let locked = |(status, body): (StatusCode, Value)| {
        assert_eq!((status, body["code"].as_str()), (StatusCode::CONFLICT, Some("version_locked")));
    };
    locked(c.app.put(&c.owner, &lesson, lesson_body(2, "Sửa")).await);
    let body = json!({ "chapter": "Chương 1", "title": "Bài 2" });
    locked(c.app.post(&c.owner, &c.path("/lessons"), Some(body)).await);
    let row = c.detail(&c.owner).await["rowVersion"].clone();
    locked(c.app.put(&c.owner, &c.path("/criteria"), json!({ "rowVersion": row, "items": [] })).await);
    assert_eq!(c.delete(&c.owner, &lesson).await, StatusCode::CONFLICT);
    assert_eq!(c.delete(&c.owner, &c.path("")).await, StatusCode::CONFLICT);
    assert_eq!(c.delete(&c.owner, &c.path("/submission")).await, StatusCode::OK);
    assert_eq!(c.app.put(&c.owner, &lesson, lesson_body(2, "Sửa")).await.0, StatusCode::OK);
}

#[tokio::test]
async fn the_submitter_cannot_approve_but_an_admin_can_and_it_is_recorded() {
    let c = draft().await;
    c.submit(&c.owner).await;
    assert_eq!(c.publish(&c.owner).await.0, StatusCode::FORBIDDEN);
    assert_eq!(c.delete(&c.owner, &c.path("/submission")).await, StatusCode::OK);
    let admin = staff(&c.app, "admin").await;
    c.submit(&admin).await;
    assert_eq!(c.publish(&admin).await.0, StatusCode::OK);
    let own: bool = sqlx::query_scalar(
        "select (detail->>'selfApproved')::bool from audit_log where action = 'version.published'",
    )
    .fetch_one(&c.app.pool)
    .await
    .expect("nhật ký");
    assert!(own);
    assert_eq!(c.publish(&admin).await.0, StatusCode::CONFLICT);
}

#[tokio::test]
async fn outsiders_find_nothing() {
    let c = draft().await;
    let outsider = c.app.user().await;
    let body = json!({ "body": "Xem lại" });
    let (status, comment) = c.app.post(&c.owner, &c.path("/comments"), Some(body.clone())).await;
    assert_eq!(status, StatusCode::CREATED);
    let lesson = format!("/api/lessons/{}", c.lesson);
    let course = format!("/api/courses/{}", c.course);
    let resolution = format!("/api/review-comments/{}/resolution", text(&comment["id"]));
    // Chủ khóa khác chưa thấy gì khi bản còn là nháp.
    for user in [&outsider, &c.reviewer] {
        let reads = [course.clone(), c.path(""), c.path("/check"), c.path("/changes"), c.path("/comments"), lesson.clone()];
        for path in reads {
            assert_eq!(c.app.get(user, &path).await.0, StatusCode::NOT_FOUND, "{path}");
        }
        let puts = [
            (c.path("/outline"), json!({ "rowVersion": 1, "chapters": [] })),
            (c.path("/criteria"), json!({ "rowVersion": 1, "items": [] })),
            (lesson.clone(), lesson_body(2, "Lạ")),
            (format!("{course}/owner"), json!({ "email": "a@example.test", "reason": "Đổi người phụ trách" })),
            (resolution.clone(), json!({ "resolved": true })),
        ];
        for (path, body) in puts {
            assert_eq!(c.app.put(user, &path, body).await.0, StatusCode::NOT_FOUND, "{path}");
        }
        let posts = [
            (c.path("/lessons"), Some(json!({ "chapter": "C", "title": "Bài" }))),
            (c.path("/submission"), Some(json!({ "changes": "x" }))),
            (c.path("/review"), Some(json!({ "decision": "publish" }))),
            (c.path("/archive"), None),
            (c.path("/comments"), Some(body.clone())),
            (format!("{course}/draft"), None),
            (format!("{lesson}/copy"), None),
        ];
        for (path, body) in posts {
            assert_eq!(c.app.post(user, &path, body).await.0, StatusCode::NOT_FOUND, "{path}");
        }
        for path in [c.path(""), c.path("/submission"), lesson.clone()] {
            assert_eq!(c.delete(user, &path).await, StatusCode::NOT_FOUND, "{path}");
        }
    }
    assert_eq!(c.app.get(&outsider, "/api/course-reviews").await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn an_outline_missing_a_lesson_is_a_conflict() {
    let c = draft().await;
    let (status, copy) = c.app.post(&c.owner, &format!("/api/lessons/{}/copy", c.lesson), None).await;
    assert_eq!(status, StatusCode::CREATED);
    let row = c.detail(&c.owner).await["rowVersion"].clone();
    let outline = |ids: Value| json!({ "rowVersion": row, "chapters": [{ "title": "Chương 1", "lessonIds": ids }] });
    for ids in [json!([c.lesson]), json!([c.lesson, c.lesson]), json!([c.lesson, Uuid::new_v4()])] {
        assert_eq!(c.app.put(&c.owner, &c.path("/outline"), outline(ids)).await.0, StatusCode::CONFLICT);
    }
    let (status, detail) = c.app.put(&c.owner, &c.path("/outline"), outline(json!([copy["id"], c.lesson]))).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(detail["chapters"][0]["lessons"][0]["id"], copy["id"]);
}

#[tokio::test]
async fn a_new_draft_points_its_exam_criterion_at_its_own_exam() {
    let mut c = draft().await;
    let version: Uuid = c.version.parse().expect("mã bản");
    let exam: Uuid = sqlx::query_scalar(
        "insert into exams (version_id, title, duration_minutes, pass_percent) values ($1, 'Đề', 30, 60) returning id",
    )
    .bind(version)
    .fetch_one(&c.app.pool)
    .await
    .expect("đề");
    sqlx::query(
        "with q as (insert into questions (course_id, kind, topic, difficulty, prompt)
                    select course_id, 'written', 'chung', 1, '{}' from course_versions where id = $1 returning id)
         insert into exam_questions (exam_id, question_id, position, points) select $2, id, 1, 5 from q",
    )
    .bind(version)
    .bind(exam)
    .execute(&c.app.pool)
    .await
    .expect("câu hỏi");
    let row = c.detail(&c.owner).await["rowVersion"].clone();
    let body = json!({ "rowVersion": row, "items": [{ "label": "Thi", "kind": "exam", "required": true, "examId": exam }] });
    assert_eq!(c.app.put(&c.owner, &c.path("/criteria"), body).await.0, StatusCode::OK);
    c.submit(&c.owner).await;
    assert_eq!(c.publish(&c.reviewer).await.0, StatusCode::OK);

    let (status, next) = c.app.post(&c.owner, &format!("/api/courses/{}/draft", c.course), None).await;
    assert_eq!(status, StatusCode::CREATED);
    c.version = text(&next["id"]);
    assert_eq!(next["exams"][0]["questions"], 1);
    assert_ne!(next["exams"][0]["id"], json!(exam));
    assert_eq!(next["criteria"][0]["examId"], next["exams"][0]["id"]);
    let (_, changes) = c.app.get(&c.owner, &c.path("/changes")).await;
    assert_eq!(changes["criteria"], json!([]));
    assert_eq!(changes["exams"], json!([]));
}
