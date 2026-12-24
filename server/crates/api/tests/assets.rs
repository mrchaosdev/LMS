//! Kho tệp của khóa và máy chủ nội dung.
mod support;

use axum::http::{Method, StatusCode, header};
use serde_json::{Value, json};
use support::{
    ORIGIN, TestApp, TestUser,
    classroom::staff,
    files::{PDF, PNG, fetch, upload},
};

async fn course() -> (TestApp, TestUser, String) {
    let app = TestApp::new().await;
    let owner = staff(&app, "course_owner").await;
    let body = json!({ "code": "TEP-01", "title": "Khóa có tệp" });
    let (status, course) = app.post(&owner, "/api/courses", Some(body)).await;
    assert_eq!(status, StatusCode::CREATED);
    let id = course["id"].as_str().expect("mã khóa").to_owned();
    (app, owner, id)
}

async fn delete(app: &TestApp, user: &TestUser, path: &str) -> (StatusCode, Value) {
    app.send(Method::DELETE, path, Some(&user.cookie), Some(ORIGIN), None).await
}

fn url(asset: &Value) -> &str {
    asset["url"].as_str().expect("liên kết")
}

/// Số tệp đang nằm trong kho, kể cả tệp tạm.
fn on_disk(app: &TestApp) -> usize {
    let count = |dir: &str| std::fs::read_dir(app.state.config.storage_dir.join(dir)).map_or(0, |d| d.count());
    count("assets") + count("_upload")
}

#[tokio::test]
async fn disguised_and_oversized_files_leave_nothing_behind() {
    let (app, owner, course) = course().await;
    let fakes: [(&str, &[u8]); 5] = [
        ("image", b"<svg xmlns='http://www.w3.org/2000/svg'/>"),
        ("video", PNG),
        ("document", b"<!DOCTYPE html>"),
        ("document", b"PK\x03\x04khong phai zip"),
        ("captions", b"WEBVT\n"),
    ];
    for (kind, body) in fakes {
        let (status, problem) = upload(&app, &owner, &course, kind, "a.png", body).await;
        assert_eq!((status, problem["code"].as_str()), (StatusCode::UNPROCESSABLE_ENTITY, Some("file_rejected")), "{kind}");
    }
    let mut big = b"WEBVTT\n".to_vec();
    big.resize(1024 * 1024 + 1, b' ');
    let (status, _) = upload(&app, &owner, &course, "captions", "to.vtt", &big).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(on_disk(&app), 0);
}

#[tokio::test]
async fn the_same_content_is_stored_once_and_outsiders_find_nothing() {
    let (app, owner, course) = course().await;
    let (status, first) = upload(&app, &owner, &course, "image", "a.png", PNG).await;
    assert_eq!(status, StatusCode::CREATED);
    let id = first["id"].as_str().expect("mã tệp");
    let path = format!("/api/assets/{id}");
    let other = staff(&app, "course_owner").await;
    assert_eq!(upload(&app, &other, &course, "image", "b.png", PNG).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.get(&other, &format!("/api/courses/{course}/assets")).await.0, StatusCode::NOT_FOUND);
    assert_eq!(delete(&app, &other, &path).await.0, StatusCode::NOT_FOUND);
    assert_eq!(delete(&app, &owner, &path).await.1["usedIn"], 0);
    let (_, list) = app.get(&owner, &format!("/api/courses/{course}/assets")).await;
    assert_eq!(list["total"], 0);
    let (status, again) = upload(&app, &owner, &course, "image", "c.png", PNG).await;
    assert_eq!((status, &again["id"]), (StatusCode::OK, &first["id"]));
    assert_eq!(on_disk(&app), 1);
}

#[tokio::test]
async fn documents_download_and_links_cannot_be_reused() {
    let (app, owner, course) = course().await;
    let (_, asset) = upload(&app, &owner, &course, "document", "T%C3%A0i%20li%E1%BB%87u%22.pdf", PDF).await;
    let (status, headers, body) = fetch(&app, url(&asset), None).await;
    assert_eq!((status, body.as_slice()), (StatusCode::OK, PDF));
    assert_eq!(headers[header::CONTENT_TYPE], "application/pdf");
    assert_eq!(headers[header::X_CONTENT_TYPE_OPTIONS], "nosniff");
    assert_eq!(headers[header::ACCESS_CONTROL_ALLOW_ORIGIN], ORIGIN);
    let disposition = headers[header::CONTENT_DISPOSITION].to_str().expect("chữ");
    assert!(disposition.starts_with("attachment;") && disposition.ends_with("T%C3%A0i%20li%E1%BB%87u%22.pdf"));
    assert!(!headers[header::CONTENT_SECURITY_POLICY].to_str().expect("chữ").contains("script"));
    // Liên kết tệp không mở được đường gói, và chữ ký sai là 404.
    let as_package = format!("{}/file.pdf", url(&asset).replace("/f/", "/p/"));
    assert_eq!(fetch(&app, &as_package, None).await.0, StatusCode::NOT_FOUND);
    // Kéo dài hạn trong liên kết mà giữ chữ ký cũ. Tên miền cũng có dấu chấm nên tách ra trước.
    let (origin, link) = url(&asset).split_once("/f/").expect("liên kết tệp");
    let forged = format!("{origin}/f/{}", link.replacen('.', "9.", 1));
    assert_eq!(fetch(&app, &forged, None).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn video_answers_range_requests() {
    let (app, owner, course) = course().await;
    let video = b"\0\0\0\x18ftypisom0123456789";
    let (status, asset) = upload(&app, &owner, &course, "video", "v.mp4", video).await;
    assert_eq!(status, StatusCode::CREATED);
    let (status, headers, body) = fetch(&app, url(&asset), Some("bytes=4-7")).await;
    assert_eq!((status, body.as_slice()), (StatusCode::PARTIAL_CONTENT, b"ftyp".as_slice()));
    assert_eq!(headers[header::CONTENT_TYPE], "video/mp4");
}
