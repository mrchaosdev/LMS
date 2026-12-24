//! Danh mục công khai và thông tin danh mục của khóa.
mod support;

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use support::{
    TestApp,
    catalog::listed,
    classroom::{learner, staff},
};

async fn open(app: &TestApp, path: &str) -> (StatusCode, Value) {
    app.send(Method::GET, path, None, None, None).await
}

fn slugs(page: &Value) -> Vec<&str> {
    page["items"].as_array().expect("trang").iter().filter_map(|i| i["slug"].as_str()).collect()
}

async fn run(app: &TestApp, sql: &'static str, id: uuid::Uuid) {
    sqlx::query(sql).bind(id).execute(&app.pool).await.expect(sql);
}

#[tokio::test]
async fn public_catalog_hides_unlisted_courses_counts_and_emails() {
    let app = TestApp::new().await;
    let shown = listed(&app, "khoa-hien", "Khóa hiện").await;
    let hidden = listed(&app, "khoa-an", "Khóa ẩn").await;
    run(&app, "update courses set listed_at = null where id = $1", hidden.course_id).await;
    run(
        &app,
        "with teacher as (
           select s.user_id from course_versions v
           join classes cl on cl.version_id = v.id
           join class_staff s on s.class_id = cl.id and s.role = 'instructor'
           where v.course_id = $1 limit 1
         ), profile as (
           insert into instructor_profiles (user_id, headline) select user_id, 'Chuyên gia đánh giá' from teacher
           returning user_id
         )
         insert into course_instructors (course_id, user_id, position) select $1, user_id, 1 from profile",
        shown.course_id,
    )
    .await;

    let (status, page) = open(&app, "/api/catalog/courses").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(slugs(&page), ["khoa-hien"]);
    assert_eq!(page["total"], 1);
    assert_eq!(open(&app, "/api/catalog/courses/khoa-an").await.0, StatusCode::NOT_FOUND);
    let (_, classes) = open(&app, "/api/catalog/classes").await;
    assert_eq!(classes["total"], 1);
    assert_eq!(classes["items"][0]["courseSlug"], "khoa-hien");

    let (status, detail) = open(&app, "/api/catalog/courses/khoa-hien").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(detail["classes"][0]["seats"], "open");
    for body in [&page, &detail, &classes] {
        let text = body.to_string();
        assert!(!text.contains('@'), "lộ email: {text}");
        assert!(!text.contains("capacity") && !text.contains("seatsLeft"), "lộ số chỗ: {text}");
    }
    let (_, fields) = open(&app, "/api/catalog/fields").await;
    assert_eq!(fields.as_array().map(Vec::len), Some(7));
    assert_eq!(fields[0], json!({ "field": "quality", "count": 1 }));

    run(&app, "update classes set capacity = 3 where id = $1", shown.room.class_id).await;
    let (_, classes) = open(&app, "/api/catalog/classes").await;
    assert_eq!(classes["items"][0]["seats"], "few");
    run(&app, "update classes set capacity = 1 where id = $1", shown.room.class_id).await;
    learner(&app, &shown.room).await;
    let (_, classes) = open(&app, "/api/catalog/classes").await;
    assert_eq!(classes["items"][0]["seats"], "full");
}

#[tokio::test]
async fn catalog_filters_and_sorts() {
    let app = TestApp::new().await;
    let first = listed(&app, "danh-gia", "Đánh giá nội bộ").await;
    let second = listed(&app, "an-toan", "An toàn lao động").await;
    run(
        &app,
        "update courses set field = 'safety', level = 'lead', price_vnd = 500000,
                listed_at = now() + interval '1 minute' where id = $1",
        second.course_id,
    )
    .await;
    run(&app, "update classes set starts_on = current_date + 3 where id = $1", second.room.class_id).await;
    learner(&app, &first.room).await;

    for (query, expected) in [
        ("sort=popular", ["danh-gia", "an-toan"]),
        ("sort=soonest", ["an-toan", "danh-gia"]),
        ("sort=newest", ["an-toan", "danh-gia"]),
        ("sort=price", ["an-toan", "danh-gia"]),
    ] {
        let (status, page) = open(&app, &format!("/api/catalog/courses?{query}")).await;
        assert_eq!(status, StatusCode::OK, "{query}");
        assert_eq!(slugs(&page), expected, "{query}");
    }
    for (query, expected) in [
        ("q=danh%20gia", "danh-gia"),
        ("field=safety", "an-toan"),
        ("level=foundation", "danh-gia"),
    ] {
        let (_, page) = open(&app, &format!("/api/catalog/courses?{query}")).await;
        assert_eq!(slugs(&page), [expected], "{query}");
    }
    let (_, page) = open(&app, "/api/catalog/courses?mode=self_paced").await;
    assert_eq!(page["total"], 0);
    for query in ["sort=rating", "field=other", "pageSize=30"] {
        let status = open(&app, &format!("/api/catalog/courses?{query}")).await.0;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{query}");
    }
}

#[tokio::test]
async fn owner_edits_only_own_listing() {
    let app = TestApp::new().await;
    let mine = listed(&app, "cua-toi", "Của tôi").await;
    let other = listed(&app, "cua-nguoi", "Của người khác").await;
    let owner = staff(&app, "course_owner").await;
    sqlx::query("update courses set owner_id = $2 where id = $1")
        .bind(mine.course_id)
        .bind(owner.id)
        .execute(&app.pool)
        .await
        .expect("giao khóa");

    let (status, page) = app.get(&owner, "/api/admin/courses").await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(page["total"], 1);
    assert_eq!(page["items"][0]["slug"], "cua-toi");
    let path = format!("/api/admin/courses/{}/listing", mine.course_id);
    let foreign = format!("/api/admin/courses/{}/listing", other.course_id);
    assert_eq!(app.get(&owner, &foreign).await.0, StatusCode::NOT_FOUND);
    let (status, mut listing) = app.get(&owner, &path).await;
    assert_eq!(status, StatusCode::OK);
    let body = |v: &mut Value| {
        let object = v.as_object_mut().expect("listing");
        object.remove("id");
        object.remove("code");
        v.clone()
    };
    let input = body(&mut listing);
    assert_eq!(app.put(&owner, &foreign, input.clone()).await.0, StatusCode::NOT_FOUND);

    let mut short = input.clone();
    short["outcomes"] = json!(["Một"]);
    assert_eq!(app.put(&owner, &path, short).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let mut taken = input.clone();
    taken["slug"] = json!("cua-nguoi");
    assert_eq!(app.put(&owner, &path, taken).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let (status, saved) = app.put(&owner, &path, input.clone()).await;
    assert_eq!(status, StatusCode::OK);
    assert_ne!(saved["version"], input["version"]);
    assert_eq!(app.put(&owner, &path, input).await.0, StatusCode::CONFLICT);

    let outsider = staff(&app, "instructor").await;
    assert_eq!(app.get(&outsider, "/api/admin/courses").await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.get(&outsider, &path).await.0, StatusCode::NOT_FOUND);
    let admin = staff(&app, "admin").await;
    assert_eq!(app.get(&admin, "/api/admin/courses").await.1["total"], 2);
}
