//! Khóa tiên quyết, lộ trình và nhắc tái chứng nhận.
mod support;

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use support::{
    ORIGIN, TestApp, TestClass, TestUser,
    classroom::{count, staff},
};
use uuid::Uuid;

async fn email(app: &TestApp, user: &TestUser) -> String {
    sqlx::query_scalar("select email from users where id = $1").bind(user.id).fetch_one(&app.pool).await.expect("email")
}

/// Đạt khóa của lớp: quyết định đạt và chứng chỉ hết hạn sau `days` ngày. Trả mã chứng chỉ.
async fn pass(app: &TestApp, class: &TestClass, user: &TestUser, by: &TestUser, days: i32) -> (Uuid, String) {
    let enrollment = app.enroll(class, user).await;
    sqlx::query("insert into decisions (enrollment_id, passed, released_by) values ($1, true, $2)")
        .bind(enrollment)
        .bind(by.id)
        .execute(&app.pool)
        .await
        .expect("quyết định");
    let code = Uuid::new_v4().simple().to_string();
    sqlx::query(
        "insert into certificates (public_code, enrollment_id, issued_by, expires_on)
         values ($1, $2, $3, (now() at time zone 'Asia/Ho_Chi_Minh')::date + $4)",
    )
    .bind(&code)
    .bind(enrollment)
    .bind(by.id)
    .bind(days)
    .execute(&app.pool)
    .await
    .expect("chứng chỉ");
    (enrollment, code)
}

fn requirements(course: Uuid) -> String {
    format!("/api/courses/{course}/requirements")
}

#[tokio::test]
async fn requirements_block_until_passed_or_waived() {
    let app = TestApp::new().await;
    let admin = staff(&app, "admin").await;
    let (first, second) = (app.class().await, app.class().await);
    let body = json!({ "courseIds": [first.course_id] });
    let (status, view) = app.put(&admin, &requirements(second.course_id), body.clone()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(view["requirements"][0]["id"], json!(first.course_id));

    let outsider = app.user().await;
    assert_eq!(app.put(&outsider, &requirements(second.course_id), body).await.0, StatusCode::NOT_FOUND);
    // Vòng: khóa đầu không thể đòi khóa thứ hai.
    let cycle = json!({ "courseIds": [second.course_id] });
    let (status, problem) = app.put(&admin, &requirements(first.course_id), cycle).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(problem["fields"]["courseIds"].is_string());
    let own = json!({ "courseIds": [first.course_id] });
    assert_eq!(app.put(&admin, &requirements(first.course_id), own).await.0, StatusCode::UNPROCESSABLE_ENTITY);

    let (passed, fresh) = (app.user().await, app.user().await);
    pass(&app, &first, &passed, &admin, 365).await;
    let path = format!("/api/classes/{}/enrollments", second.class_id);
    let both = json!([
        { "email": email(&app, &passed).await, "fullName": "Đã đạt" },
        { "email": email(&app, &fresh).await, "fullName": "Chưa đạt" },
        { "email": "moi@example.test", "fullName": "Người mới" },
    ]);
    let (status, result) = app.post(&admin, &path, Some(json!({ "learners": both }))).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(result["added"], 1);
    assert_eq!(result["blocked"].as_array().map(Vec::len), Some(2));
    // Người bị giữ lại không được tạo tài khoản.
    assert_eq!(count(&app, "select count(*) from users where email = 'moi@example.test'").await, 0);

    let short = json!({ "learners": both, "waiver": "ngắn" });
    assert_eq!(app.post(&admin, &path, Some(short)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let waived = json!({ "learners": both, "waiver": "Đã có chứng chỉ tương đương bên ngoài" });
    let (status, result) = app.post(&admin, &path, Some(waived)).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!((result["added"].as_i64(), result["already"].as_i64()), (Some(2), Some(1)));
    let waivers = "select count(*) from enrollments where requirement_waiver is not null";
    assert_eq!(count(&app, waivers).await, 2);

    let (status, rows) = app.get(&admin, &format!("/api/classes/{}/learners", second.class_id)).await;
    assert_eq!(status, StatusCode::OK);
    let missing = |row: &Value| row["missingRequirements"].as_array().map(Vec::len);
    let lacking = rows["items"].as_array().expect("dòng").iter().filter(|r| missing(r) == Some(1)).count();
    assert_eq!(lacking, 2);
}

fn path_body(code: &str, courses: &[Uuid]) -> Value {
    let courses: Vec<Value> = courses.iter().map(|id| json!({ "courseId": id, "required": true })).collect();
    json!({ "code": code, "title": "Lộ trình thử", "summary": "", "courses": courses })
}

#[tokio::test]
async fn path_counts_courses_passed_before_assignment() {
    let app = TestApp::new().await;
    let coordinator = staff(&app, "coordinator").await;
    let (first, second) = (app.class().await, app.class().await);
    let learner = app.user().await;
    pass(&app, &first, &learner, &coordinator, 365).await;
    let courses = [first.course_id, second.course_id];

    let (status, path) = app.post(&coordinator, "/api/paths", Some(path_body("LT-1", &courses))).await;
    assert_eq!(status, StatusCode::CREATED);
    let id = path["id"].as_str().expect("mã").to_owned();
    let again = app.post(&coordinator, "/api/paths", Some(path_body("LT-1", &courses))).await;
    assert_eq!(again.0, StatusCode::CONFLICT);
    let twice = [first.course_id, first.course_id];
    let bad = app.post(&coordinator, "/api/paths", Some(path_body("LT-2", &twice))).await;
    assert_eq!(bad.0, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(app.get(&learner, "/api/paths").await.0, StatusCode::FORBIDDEN);

    let learners = format!("/api/paths/{id}/learners");
    let body = json!({ "emails": [email(&app, &learner).await, "khong-co@example.test"], "dueOn": "2020-01-01" });
    let (status, result) = app.post(&coordinator, &learners, Some(body.clone())).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(result["assigned"], 1);
    assert_eq!(result["unknown"], json!(["khong-co@example.test"]));
    assert_eq!(app.post(&learner, &learners, Some(body.clone())).await.0, StatusCode::FORBIDDEN);

    let (_, mine) = app.get(&learner, "/api/me/paths").await;
    assert_eq!(mine[0]["state"], "behind");
    assert_eq!(mine[0]["courses"][0]["state"], "passed");
    assert_eq!(mine[0]["courses"][1]["state"], "ready");
    let (_, rows) = app.get(&coordinator, &learners).await;
    assert_eq!((rows["items"][0]["done"].as_i64(), rows["items"][0]["total"].as_i64()), (Some(1), Some(2)));

    let retired = json!({ "retired": true });
    assert_eq!(app.put(&coordinator, &format!("/api/paths/{id}/retired"), retired).await.0, StatusCode::OK);
    assert_eq!(app.post(&coordinator, &learners, Some(body)).await.0, StatusCode::CONFLICT);
    let one = format!("{learners}/{}", learner.id);
    let delete = |path: String| {
        let cookie = coordinator.cookie.clone();
        let app = &app;
        async move { app.send(Method::DELETE, &path, Some(&cookie), Some(ORIGIN), None).await.0 }
    };
    assert_eq!(delete(one.clone()).await, StatusCode::NO_CONTENT);
    assert_eq!(delete(one).await, StatusCode::NOT_FOUND);
    assert_eq!(app.get(&learner, "/api/me/paths").await.1, json!([]));
}

async fn reminders(app: &TestApp) -> u64 {
    lms_api::enqueue_reminders(&app.pool).await.expect("xếp thư nhắc")
}

async fn sent_marks(app: &TestApp) -> i64 {
    count(app, "select count(*) from recertification_notices").await
}

#[tokio::test]
async fn recertification_reminds_once_per_milestone() {
    let app = TestApp::new().await;
    let admin = staff(&app, "admin").await;
    let class = app.class().await;
    let learner = app.user().await;
    // Còn 20 ngày: mốc 90 và 30 đã lỡ, chỉ một thư.
    pass(&app, &class, &learner, &admin, 20).await;
    assert_eq!(reminders(&app).await, 1);
    assert_eq!(sent_marks(&app).await, 2);
    assert_eq!(reminders(&app).await, 0);
    sqlx::query("update certificates set expires_on = (now() at time zone 'Asia/Ho_Chi_Minh')::date + 7")
        .execute(&app.pool)
        .await
        .expect("lùi hạn");
    assert_eq!(reminders(&app).await, 1);
    assert_eq!(sent_marks(&app).await, 3);
    let (_, list) = app.get(&learner, "/api/me/recertifications").await;
    assert_eq!(list[0]["renewing"], false);

    // Đã ghi danh lại thì thôi.
    let other = app.user().await;
    pass(&app, &class, &other, &admin, 60).await;
    let again: Uuid = sqlx::query_scalar(
        "insert into classes (version_id, code, title, capacity, starts_on, ends_on)
         values ($1, 'LAI', 'Lớp lại', 10, current_date, current_date + 30) returning id",
    )
    .bind(class.version_id)
    .fetch_one(&app.pool)
    .await
    .expect("lớp mới");
    app.enroll_in(again, other.id).await;
    assert_eq!(reminders(&app).await, 0);
    let (_, list) = app.get(&other, "/api/me/recertifications").await;
    assert_eq!(list[0]["renewing"], true);
}
