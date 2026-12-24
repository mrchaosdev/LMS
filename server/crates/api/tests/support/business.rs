//! Doanh nghiệp, đại diện, đơn đã xác nhận và token thư mời.
use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use uuid::Uuid;

use super::{ORIGIN, TestApp, TestClass, TestUser, classroom::staff};

pub struct Company {
    pub id: Uuid,
    pub representative: TestUser,
}

pub struct Business {
    pub finance: TestUser,
    pub class: TestClass,
}

pub async fn business(app: &TestApp) -> Business {
    Business { finance: staff(app, "finance").await, class: app.class().await }
}

pub fn id_of(value: &Value) -> Uuid {
    value["id"].as_str().and_then(|v| v.parse().ok()).unwrap_or_else(|| panic!("thiếu id: {value}"))
}

pub async fn company(app: &TestApp, finance: &TestUser, name: &str) -> Company {
    let body = json!({ "name": name, "taxCode": null });
    let (status, view) = app.post(finance, "/api/organizations", Some(body)).await;
    assert_eq!(status, StatusCode::CREATED, "{view}");
    let id = id_of(&view);
    let representative = app.user().await;
    sqlx::query("insert into memberships (user_id, organization_id, role) values ($1, $2, 'employer')")
        .bind(representative.id)
        .bind(id)
        .execute(&app.pool)
        .await
        .expect("cấp vai đại diện");
    Company { id, representative }
}

pub fn order_body(company: &Company, class_id: Uuid, seats: i32) -> Value {
    json!({ "organizationId": company.id, "classId": class_id, "seatsTotal": seats, "unitPriceVnd": 500_000,
            "expiresOn": "2099-12-31" })
}

/// Đơn đã xác nhận.
pub async fn order(app: &TestApp, shop: &Business, company: &Company, seats: i32) -> Uuid {
    let body = order_body(company, shop.class.class_id, seats);
    let (status, view) = app.post_keyed(&shop.finance, "/api/orders", Uuid::new_v4(), body).await;
    assert_eq!(status, StatusCode::CREATED, "{view}");
    let id = id_of(&view);
    let body = json!({ "status": "confirmed", "reason": "Đã nhận hợp đồng ký" });
    let (status, view) = app.put(&shop.finance, &format!("/api/orders/{id}/status"), body).await;
    assert_eq!(status, StatusCode::OK, "{view}");
    id
}

pub fn people(emails: &[&str]) -> Value {
    let people: Vec<Value> = emails.iter().map(|e| json!({ "email": e, "fullName": "Người học" })).collect();
    json!({ "people": people })
}

pub async fn assign(app: &TestApp, who: &TestUser, order: Uuid, emails: &[&str]) -> (StatusCode, Value) {
    app.post_keyed(who, &format!("/api/orders/{order}/seats"), Uuid::new_v4(), people(emails)).await
}

pub async fn seats(app: &TestApp, who: &TestUser, order: Uuid) -> Vec<Value> {
    let (status, page) = app.get(who, &format!("/api/orders/{order}/seats")).await;
    assert_eq!(status, StatusCode::OK, "{page}");
    page["items"].as_array().cloned().expect("danh sách chỗ")
}

/// Chạy việc nền rồi lấy token trong thư mời gửi tới `email`.
pub async fn invitation_token(app: &TestApp, email: &str) -> String {
    lms_api::run_jobs(&app.state).await.expect("chạy việc nền");
    let marker = format!("{ORIGIN}/loi-moi#token=");
    std::fs::read_dir(&app.state.config.mail_dir)
        .expect("thư mục thư")
        .map(|entry| std::fs::read_to_string(entry.expect("tệp thư").path()).expect("đọc thư"))
        .filter(|text| text.starts_with(&format!("To: {email}\r\n")))
        .find_map(|text| Some(text.split_once(&marker)?.1.chars().take_while(char::is_ascii_hexdigit).collect()))
        .expect("thư mời")
}

/// Gọi như khách: không phiên.
pub async fn guest(app: &TestApp, path: &str, body: Value) -> (StatusCode, Value) {
    app.send(Method::POST, path, None, Some(ORIGIN), Some(body)).await
}
