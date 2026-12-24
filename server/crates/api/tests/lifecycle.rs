//! Sửa và hủy lớp, rút, chuyển lớp, hồ sơ và xuất Excel.
mod support;

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use support::{
    ORIGIN, TestApp,
    classroom::{Classroom, attend_and_practise, classroom, count, learner, staff},
};
use uuid::Uuid;

const REASON: &str = "Khách đề nghị bằng văn bản";

fn reason() -> Value {
    json!({ "reason": REASON })
}

fn update_body(version: i64, room_title: &str, coordinator: &str, instructor: &str) -> Value {
    json!({ "version": version, "title": room_title, "capacity": 20, "startsOn": "2099-01-01", "endsOn": "2099-02-01",
            "instructorEmails": [instructor], "coordinatorEmails": [coordinator] })
}

async fn email(app: &TestApp, id: Uuid) -> String {
    sqlx::query_scalar("select email from users where id = $1").bind(id).fetch_one(&app.pool).await.expect("email")
}

/// Lớp thứ hai cùng phiên bản, cùng điều phối viên.
async fn sibling(app: &TestApp, room: &Classroom) -> Uuid {
    let id: Uuid = sqlx::query_scalar(
        "insert into classes (version_id, code, title, capacity, starts_on, ends_on)
         values ($1, 'L2', 'Lớp hai', 30, current_date, current_date + 7) returning id",
    )
    .bind(room.version_id)
    .fetch_one(&app.pool)
    .await
    .expect("tạo lớp");
    sqlx::query("insert into class_staff (class_id, user_id, role) values ($1, $2, 'coordinator')")
        .bind(id)
        .bind(room.coordinator.id)
        .execute(&app.pool)
        .await
        .expect("phân công");
    id
}

#[tokio::test]
async fn a_stale_version_is_a_conflict() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let coordinator = email(&app, room.coordinator.id).await;
    let instructor = email(&app, room.instructor.id).await;
    let body = update_body(1, "Tên mới", &coordinator, &instructor);
    let (status, view) = app.put(&room.coordinator, &room.path(""), body.clone()).await;
    assert_eq!((status, &view["version"]), (StatusCode::OK, &json!(2)), "{view}");
    let (status, problem) = app.put(&room.coordinator, &room.path(""), body).await;
    assert_eq!((status, &problem["code"]), (StatusCode::CONFLICT, &json!("conflict")));
}

#[tokio::test]
async fn outsiders_get_not_found() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let who = learner(&app, &room).await;
    let other = staff(&app, "coordinator").await;
    let session = json!({ "startsAt": "2099-01-01T01:00:00Z", "endsAt": "2099-01-01T02:00:00Z" });
    let one = room.path(&format!("/sessions/{}", room.session_id));
    let enrollment = format!("/api/enrollments/{}", who.enrollment);
    let calls = [
        (Method::PUT, room.path(""), Some(update_body(1, "x", "a@x.test", "b@x.test"))),
        (Method::POST, room.path("/sessions"), Some(session.clone())),
        (Method::PUT, one.clone(), Some(session)),
        (Method::DELETE, one, None),
        (Method::POST, room.path("/cancel"), Some(reason())),
        (Method::GET, room.path("/learners.xlsx"), None),
        (Method::POST, format!("{enrollment}/withdrawal"), Some(reason())),
        (Method::POST, format!("{enrollment}/transfer"), Some(json!({ "classId": room.class_id, "reason": REASON }))),
        (Method::GET, "/api/admin/users.xlsx".into(), None),
        (Method::GET, "/api/admin/audit.xlsx".into(), None),
        (Method::GET, "/api/admin/certificates.xlsx".into(), None),
    ];
    for (method, path, body) in calls {
        let (status, _) = app.send(method.clone(), &path, Some(&other.cookie), Some(ORIGIN), body).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{method} {path}");
    }
}

#[tokio::test]
async fn a_cancelled_class_accepts_no_more_writes() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let who = learner(&app, &room).await;
    let (status, view) = app.post(&room.coordinator, &room.path("/cancel"), Some(reason())).await;
    assert_eq!((status, &view["cancelled"]), (StatusCode::OK, &json!(true)), "{view}");
    assert_eq!(count(&app, "select count(*) from jobs where kind = 'class_notice'").await, 1);

    let attendance = json!({ "entries": [{ "enrollmentId": who.enrollment, "present": true }] });
    let path = room.path(&format!("/sessions/{}/attendance", room.session_id));
    let session = json!({ "startsAt": "2099-01-01T01:00:00Z", "endsAt": "2099-01-01T02:00:00Z" });
    let evidence = json!({ "criterionId": room.practical, "status": "met" });
    let enroll = json!({ "learners": [{ "email": "moi@x.test", "fullName": "Mới" }] });
    let answers = [
        app.put(&room.instructor, &path, attendance).await,
        app.post(&room.coordinator, &room.path("/sessions"), Some(session)).await,
        app.post(&room.instructor, &format!("/api/enrollments/{}/evidence", who.enrollment), Some(evidence)).await,
        app.post(&room.coordinator, &room.path("/enrollments"), Some(enroll)).await,
        app.post(&who.user, &format!("/api/exams/{}/attempts", room.exam_id), Some(json!({ "enrollmentId": who.enrollment }))).await,
        app.post(&room.coordinator, &room.path("/cancel"), Some(reason())).await,
    ];
    for (status, problem) in answers {
        assert_eq!((status, &problem["code"]), (StatusCode::CONFLICT, &json!("class_cancelled")));
    }
}

#[tokio::test]
async fn withdrawing_frees_the_seat_in_class() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let who = learner(&app, &room).await;
    let path = format!("/api/enrollments/{}/withdrawal", who.enrollment);
    assert_eq!(app.post(&room.coordinator, &path, Some(reason())).await.0, StatusCode::NO_CONTENT);
    assert_eq!(app.post(&room.coordinator, &path, Some(reason())).await.0, StatusCode::CONFLICT);
    let (_, class) = app.get(&room.coordinator, &room.path("")).await;
    assert_eq!(class["counts"]["enrolled"], 0);
    let (_, page) = app.get(&room.coordinator, &room.path("/learners?state=withdrawn")).await;
    assert_eq!(page["total"], 1);
}

#[tokio::test]
async fn a_transfer_carries_evidence_with_its_original_recorder() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let who = learner(&app, &room).await;
    attend_and_practise(&app, &room, &who).await;
    let target = sibling(&app, &room).await;
    let path = format!("/api/enrollments/{}/transfer", who.enrollment);
    let body = json!({ "classId": target, "reason": REASON });
    let (status, moved) = app.post(&room.coordinator, &path, Some(body)).await;
    assert_eq!(status, StatusCode::OK, "{moved}");
    let new: Uuid = moved["enrollmentId"].as_str().and_then(|v| v.parse().ok()).expect("ghi danh mới");
    let kept: bool = sqlx::query_scalar(
        "select exists (select 1 from evidence a join evidence b on b.criterion_id = a.criterion_id
           and b.recorded_by = a.recorded_by and b.recorded_at = a.recorded_at
         where a.enrollment_id = $1 and b.enrollment_id = $2 and a.criterion_id = $3)",
    )
    .bind(who.enrollment)
    .bind(new)
    .bind(room.practical)
    .fetch_one(&app.pool)
    .await
    .expect("so bằng chứng");
    assert!(kept);
}

#[tokio::test]
async fn changing_an_email_closes_that_users_sessions() {
    let app = TestApp::new().await;
    let admin = staff(&app, "admin").await;
    let user = app.user().await;
    let path = format!("/api/admin/users/{}/profile", user.id);
    let body = json!({ "fullName": "Tên Mới", "email": "moi@x.test", "reason": REASON });
    let (status, view) = app.put(&admin, &path, body).await;
    assert_eq!((status, &view["email"]), (StatusCode::OK, &json!("moi@x.test")), "{view}");
    assert_eq!(app.get(&user, "/api/auth/me").await.0, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn exports_follow_the_list_filter_and_are_logged() {
    let app = TestApp::new().await;
    let admin = staff(&app, "admin").await;
    app.user().await;
    let (status, _) = app.get(&admin, "/api/admin/users.xlsx?role=admin").await;
    assert_eq!(status, StatusCode::OK);
    let rows: i64 = count(&app, "select (detail->>'rows')::bigint from audit_log where action = 'data.exported'").await;
    assert_eq!(rows, 1);
}

/// Xếp đăng ký vào lớp cần tìm lớp theo tên khóa, kể cả khi lớp đặt tên khác.
#[tokio::test]
async fn classes_are_found_by_course_title() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let other = sibling(&app, &room).await;
    sqlx::query(
        "update courses set title = 'Quản lý năng lượng'
         where id = (select course_id from course_versions where id = $1)",
    )
    .bind(room.version_id)
    .execute(&app.pool)
    .await
    .expect("đổi tên khóa");
    let (status, page) = app.get(&room.coordinator, "/api/classes?q=nang%20luong").await;
    assert_eq!((status, &page["total"]), (StatusCode::OK, &json!(2)), "{page}");
    assert!(page["items"].as_array().expect("danh sách").iter().any(|c| c["id"] == json!(other)));
}
