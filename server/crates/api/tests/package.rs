//! Xuất bài tự soạn, rồi nhập lại chính gói đó.
mod support;

use axum::http::StatusCode;
use serde_json::{Value, json};
use support::{TestApp, classroom::staff, files::{PNG, download, upload}};

#[tokio::test]
async fn an_exported_lesson_comes_back_as_a_valid_package() {
    let app = TestApp::new().await;
    let owner = staff(&app, "course_owner").await;
    let (_, course) = app.post(&owner, "/api/courses", Some(json!({ "code": "XUAT-01", "title": "Khóa xuất gói" }))).await;
    let course_id = course["id"].as_str().expect("mã khóa").to_owned();
    let version = course["openVersionId"].as_str().expect("bản nháp").to_owned();
    let empty = format!("/api/course-versions/{version}/scorm.zip");
    assert_eq!(download(&app, &owner, &empty).await.0, StatusCode::CONFLICT);

    let (_, asset) = upload(&app, &owner, &course_id, "image", "gian-giao.png", PNG).await;
    let path = format!("/api/course-versions/{version}/lessons");
    let (_, lesson) = app.post(&owner, &path, Some(json!({ "chapter": "Mở đầu", "title": "Bài một" }))).await;
    let lesson_path = format!("/api/lessons/{}", lesson["id"].as_str().expect("mã bài"));
    let blocks = json!([{ "id": "a", "type": "image", "data": { "assetId": asset["id"], "alt": "Ảnh", "caption": "" } }]);
    let body = json!({ "rowVersion": lesson["rowVersion"], "title": "Bài một", "required": true, "minutes": 5, "blocks": blocks });
    assert_eq!(app.put(&owner, &lesson_path, body).await.0, StatusCode::OK);

    let (status, zip) = download(&app, &owner, &format!("{lesson_path}/scorm.zip")).await;
    assert_eq!(status, StatusCode::OK);
    let package = lms_scorm::inspect(std::io::Cursor::new(&zip), &lms_scorm::Limits::default()).expect("nhập lại được");
    assert_eq!(package.title, "Bài một");
    let image = format!("files/{}.png", asset["id"].as_str().expect("mã tệp"));
    assert!(package.files.iter().any(|f| f.path == image && f.bytes == PNG.len() as u64));
    assert_eq!(download(&app, &owner, &empty).await.0, StatusCode::OK);

    // Tệp tạm đã dọn; người ngoài không lấy được, vì gói có đáp án.
    let left = std::fs::read_dir(app.state.config.storage_dir.join("_upload")).map_or(0, |d| d.count());
    assert_eq!(left, 0);
    let outsider = staff(&app, "course_owner").await;
    let (status, body) = download(&app, &outsider, &format!("{lesson_path}/scorm.zip")).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    assert_eq!(serde_json::from_slice::<Value>(&body).expect("lỗi JSON")["code"], "not_found");
}
