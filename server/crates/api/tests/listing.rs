//! Phân trang và tìm kiếm.
mod support;

use std::collections::HashSet;

use axum::http::StatusCode;
use serde_json::json;
use support::{TestApp, classroom::*};

#[tokio::test]
async fn pages_neither_repeat_nor_skip_people_with_the_same_name() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    // 25 người cùng họ tên: chỉ id phân biệt thứ tự.
    for _ in 0..25 {
        learner(&app, &room).await;
    }
    let mut seen = HashSet::new();
    for page in 1..=2 {
        let (status, body) = app.get(&room.coordinator, &room.path(&format!("/learners?page={page}"))).await;
        assert_eq!((status, &body["total"], &body["pageSize"]), (StatusCode::OK, &json!(25), &json!(20)));
        for item in body["items"].as_array().expect("dòng") {
            assert!(seen.insert(item["enrollmentId"].to_string()));
        }
    }
    assert_eq!(seen.len(), 25);
    let (status, body) = app.get(&room.coordinator, &room.path("/learners?page=9")).await;
    assert_eq!((status, &body["items"], &body["total"]), (StatusCode::OK, &json!([]), &json!(25)));
    for query in ["page=0", "pageSize=25", "page=x", "state=khac"] {
        let status = app.get(&room.coordinator, &room.path(&format!("/learners?{query}"))).await.0;
        assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY, "{query}");
    }
}

#[tokio::test]
async fn search_ignores_accents_and_treats_wildcards_as_text() {
    let app = TestApp::new().await;
    let admin = staff(&app, "admin").await;
    let user = app.user().await;
    sqlx::query("update users set full_name = 'Đặng Thùy' where id = $1")
        .bind(user.id)
        .execute(&app.pool)
        .await
        .expect("đổi tên");
    let (status, found) = app.get(&admin, "/api/admin/users?q=dang%20thuy").await;
    assert_eq!((status, &found["total"]), (StatusCode::OK, &json!(1)));
    assert_eq!(found["items"][0]["fullName"], "Đặng Thùy");
    for wildcard in ["%25", "_", "%5C"] {
        let (_, none) = app.get(&admin, &format!("/api/admin/users?q={wildcard}")).await;
        assert_eq!(none["total"], 0, "{wildcard}");
    }
}
