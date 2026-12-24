//! Nhập câu hỏi: xem trước không ghi, lỗi theo dòng, nhập được hết hoặc không câu nào.
mod support;

use axum::{
    body::Body,
    http::{Method, Request, StatusCode, header},
};
use http_body_util::BodyExt;
use rust_xlsxwriter::Workbook;
use serde_json::{Value, json};
use support::{ORIGIN, TestApp, TestUser, classroom::{count, staff}};
use tower::ServiceExt;
use uuid::Uuid;

const HEADERS: [&str; 7] = ["Loại", "Chủ đề", "Độ khó", "Câu hỏi", "Lựa chọn A", "Lựa chọn B", "Đáp án đúng"];

fn sheet(rows: &[[&str; 7]]) -> Vec<u8> {
    let mut book = Workbook::new();
    let page = book.add_worksheet();
    for (row, cells) in (0..).zip(std::iter::once(&HEADERS).chain(rows)) {
        for (column, value) in (0..).zip(cells) {
            page.write_string(row, column, *value).expect("ghi ô");
        }
    }
    book.save_to_buffer().expect("tạo file")
}

async fn preview(app: &TestApp, user: &TestUser, course: Uuid, file: Vec<u8>) -> (StatusCode, Value) {
    let request = Request::builder()
        .method(Method::POST)
        .uri(format!("/api/courses/{course}/questions/import-preview"))
        .header(header::COOKIE, &user.cookie)
        .header(header::ORIGIN, ORIGIN)
        .body(Body::from(file))
        .expect("request");
    let response = lms_api::router(app.state.clone()).oneshot(request).await.expect("router");
    let status = response.status();
    let bytes = response.into_body().collect().await.expect("thân").to_bytes();
    (status, serde_json::from_slice(&bytes).unwrap_or(Value::Null))
}

#[tokio::test]
async fn preview_reports_rows_and_import_is_all_or_nothing() {
    let app = TestApp::new().await;
    let admin = staff(&app, "admin").await;
    let (course, _) = app.draft_course().await;
    let good = ["Một đáp án", "An toàn", "2", "Hỏi?", "Đúng", "Sai", "A"];
    let bad = ["Một đáp án", "An toàn", "9", "Hỏi?", "Đúng", "Sai", "A"];
    let stranger = app.user().await;
    assert_eq!(preview(&app, &stranger, course, sheet(&[good])).await.0, StatusCode::NOT_FOUND);
    assert_eq!(preview(&app, &admin, course, b"khong phai excel".to_vec()).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(preview(&app, &admin, course, sheet(&vec![good; 501])).await.0, StatusCode::UNPROCESSABLE_ENTITY);

    let (status, seen) = preview(&app, &admin, course, sheet(&[good, bad])).await;
    assert_eq!((status, &seen["valid"], &seen["invalid"]), (StatusCode::OK, &json!(1), &json!(1)));
    assert_eq!(seen["rows"][1]["row"], 3);
    assert!(seen["rows"][1]["error"].is_string());
    assert_eq!(count(&app, "select count(*) from questions").await, 0);

    let path = format!("/api/courses/{course}/questions/import");
    let question = seen["rows"][0]["question"].clone();
    let mut broken = question.clone();
    broken["difficulty"] = json!(9);
    let body = json!({ "questions": [question.clone(), broken] });
    assert_eq!(app.post_keyed(&admin, &path, Uuid::new_v4(), body).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(count(&app, "select count(*) from questions").await, 0);

    let key = Uuid::new_v4();
    let body = json!({ "questions": [question] });
    assert_eq!(app.post_keyed(&admin, &path, key, body.clone()).await.0, StatusCode::CREATED);
    assert_eq!(app.post_keyed(&admin, &path, key, body).await.0, StatusCode::CREATED);
    assert_eq!(count(&app, "select count(*) from questions").await, 1);
}
