//! Video và ghi chú: tua không tính, đủ phần trăm mới xong bài, ghi chú chỉ chủ đọc được.
mod support;

use axum::http::{Method, StatusCode};
use serde_json::json;
use support::{ORIGIN, TestApp, coursework::{coursework, join}};

#[tokio::test]
async fn seeking_does_not_count_and_repeats_add_no_allowance() {
    let app = TestApp::new().await;
    let work = coursework(&app).await;
    let who = join(&app, &work).await;
    let lesson = format!("/api/enrollments/{}/lessons/{}", who.enrollment, work.lesson_id);
    let (status, open) = app.get(&who.user, &lesson).await;
    assert_eq!(status, StatusCode::OK);
    assert!(!open["blocks"].to_string().contains("correct"));
    assert_eq!(open["videos"]["vid"]["done"], false);

    let video = format!("{lesson}/videos/vid");
    let (_, seek) = app.put(&who.user, &video, json!({ "position": 99, "ranges": [[0, 100]] })).await;
    assert_eq!(seek["watchedSeconds"], 0);
    for n in 0..8 {
        let body = json!({ "position": n * 12, "ranges": [[n * 12, n * 12 + 12]] });
        assert_eq!(app.put(&who.user, &video, body).await.0, StatusCode::OK);
    }
    let (_, now) = app.put(&who.user, &video, json!({ "position": 0, "ranges": [] })).await;
    assert!(now["watchedSeconds"].as_i64() <= Some(20), "{now}");

    let answer = json!({ "blockId": "cue", "choice": ["b"] });
    assert_eq!(app.post(&who.user, &format!("{lesson}/answers"), Some(answer)).await.0, StatusCode::OK);
    let done = format!("{lesson}/completion");
    let (status, problem) = app.post(&who.user, &done, None).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(problem["fields"]["blocks.vid"].is_string());

    sqlx::query("update video_progress set updated_at = now() - interval '1 hour' where enrollment_id = $1")
        .bind(who.enrollment)
        .execute(&app.pool)
        .await
        .expect("lùi giờ");
    let (_, all) = app.put(&who.user, &video, json!({ "position": 100, "ranges": [[0, 100]] })).await;
    assert_eq!(all["done"], true);
    assert_eq!(app.post(&who.user, &done, None).await.0, StatusCode::OK);

    let other = join(&app, &work).await;
    let body = json!({ "position": 1, "ranges": [] });
    assert_eq!(app.put(&other.user, &video, body).await.0, StatusCode::NOT_FOUND);
    let bad = json!({ "position": 1, "ranges": [[5, 1]] });
    assert_eq!(app.put(&who.user, &video, bad).await.0, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn notes_belong_to_their_writer_only() {
    let app = TestApp::new().await;
    let work = coursework(&app).await;
    let (who, other) = (join(&app, &work).await, join(&app, &work).await);
    let notes = format!("/api/enrollments/{}/lessons/{}/notes", who.enrollment, work.lesson_id);
    let body = json!({ "body": "riêng tư", "blockId": "vid", "atSeconds": 3 });
    let (status, note) = app.post(&who.user, &notes, Some(body)).await;
    assert_eq!(status, StatusCode::CREATED);
    let empty = json!({ "body": "" });
    assert_eq!(app.post(&who.user, &notes, Some(empty)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(app.get(&other.user, &notes).await.0, StatusCode::NOT_FOUND);

    let path = format!("/api/notes/{}", note["id"].as_str().expect("ghi chú"));
    for stranger in [&other.user, &work.instructor, &work.coordinator] {
        assert_eq!(app.put(stranger, &path, json!({ "body": "x" })).await.0, StatusCode::NOT_FOUND);
        let gone = app.send(Method::DELETE, &path, Some(&stranger.cookie), Some(ORIGIN), None).await;
        assert_eq!(gone.0, StatusCode::NOT_FOUND);
    }
    assert_eq!(app.get(&other.user, "/api/me/notes").await.1["total"], 0);
    assert_eq!(app.get(&who.user, "/api/me/notes").await.1["total"], 1);
}
