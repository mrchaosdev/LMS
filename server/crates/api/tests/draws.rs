//! Rút đề ngẫu nhiên và giờ thêm: đề đã rút cố định, hạn nộp do máy chủ tính.
mod support;

use axum::http::StatusCode;
use serde_json::{Value, json};
use support::{TestApp, coursework::{coursework, join}};

fn ids(attempt: &Value) -> Vec<String> {
    attempt["questions"].as_array().into_iter().flatten().map(|q| q["id"].to_string()).collect()
}

#[tokio::test]
async fn a_drawn_paper_stays_and_extra_time_applies() {
    let app = TestApp::new().await;
    let work = coursework(&app).await;
    let (who, plain) = (join(&app, &work).await, join(&app, &work).await);
    let accommodation = format!("/api/enrollments/{}/accommodation", who.enrollment);
    let body = json!({ "extraPercent": 50, "reason": "cần thêm thời gian làm bài" });
    assert_eq!(app.put(&plain.user, &accommodation, body.clone()).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.put(&work.instructor, &accommodation, body.clone()).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.put(&work.coordinator, &accommodation, body).await.0, StatusCode::NO_CONTENT);

    let start = format!("/api/exams/{}/attempts", work.exam_id);
    let (status, attempt) = app.post(&who.user, &start, Some(json!({ "enrollmentId": who.enrollment }))).await;
    assert_eq!(status, StatusCode::CREATED);
    let mut drawn = ids(&attempt);
    let path = format!("/api/attempts/{}", attempt["id"].as_str().expect("lượt thi"));
    assert_eq!(ids(&app.get(&who.user, &path).await.1), drawn);
    drawn.sort_unstable();
    drawn.dedup();
    assert_eq!(drawn.len(), 3);
    let minutes: f64 = sqlx::query_scalar(
        "select (extract(epoch from deadline_at - started_at) / 60)::float8 from attempts where enrollment_id = $1",
    )
    .bind(who.enrollment)
    .fetch_one(&app.pool)
    .await
    .expect("hạn nộp");
    assert!((minutes - 45.0).abs() < 0.1, "{minutes}");
    assert_eq!(app.get(&plain.user, &path).await.0, StatusCode::NOT_FOUND);
}
