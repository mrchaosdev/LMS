//! Doanh nghiệp này không thấy và không chạm được dữ liệu của doanh nghiệp kia.
mod support;

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use support::{ORIGIN, TestApp, business::*};
use uuid::Uuid;

fn ids(page: &Value) -> Vec<Uuid> {
    page["items"].as_array().expect("danh sách").iter().map(id_of).collect()
}

#[tokio::test]
async fn another_company_gets_not_found_everywhere() {
    let app = TestApp::new().await;
    let shop = business(&app).await;
    let a = company(&app, &shop.finance, "A").await;
    let b = company(&app, &shop.finance, "B").await;
    let mine = order(&app, &shop, &a, 2).await;
    let theirs = order(&app, &shop, &b, 2).await;
    assert_eq!(assign(&app, &b.representative, theirs, &["nguoi-b@x.test"]).await.0, StatusCode::OK);
    let seat = id_of(&seats(&app, &b.representative, theirs).await[0]);
    let rep = &a.representative;

    let person = json!({ "email": "c@x.test", "fullName": "C" });
    let update = json!({ "expiresOn": "2099-01-01", "reason": "Gia hạn theo đề nghị" });
    let status = json!({ "status": "cancelled", "reason": "Khách hủy hợp đồng" });
    let organization = json!({ "name": "Đổi", "taxCode": null, "active": false });
    let order = format!("/api/orders/{theirs}");
    let company_path = format!("/api/organizations/{}", b.id);
    let calls = [
        (Method::GET, order.clone(), None),
        (Method::PUT, order.clone(), Some(update.clone())),
        (Method::PUT, format!("{order}/status"), Some(status)),
        (Method::GET, format!("{order}/seats"), None),
        (Method::GET, format!("{order}/report.xlsx"), None),
        (Method::POST, format!("{order}/import-preview"), Some(json!({}))),
        (Method::PUT, format!("/api/seats/{seat}/assignee"), Some(person.clone())),
        (Method::DELETE, format!("/api/seats/{seat}/assignee"), None),
        (Method::POST, format!("/api/seats/{seat}/invitation"), None),
        (Method::GET, company_path.clone(), None),
        (Method::PUT, company_path.clone(), Some(organization)),
        (Method::PUT, format!("{company_path}/representatives"), Some(json!({ "people": [person] }))),
    ];
    for (method, path, body) in calls {
        let (status, _) = app.send(method.clone(), &path, Some(&rep.cookie), Some(ORIGIN), body).await;
        assert_eq!(status, StatusCode::NOT_FOUND, "{method} {path}");
    }
    assert_eq!(assign(&app, rep, theirs, &["c@x.test"]).await.0, StatusCode::NOT_FOUND);

    // Danh sách không lẫn, kể cả khi hỏi đích danh.
    assert_eq!(ids(&app.get(rep, "/api/orders").await.1), [mine]);
    assert!(ids(&app.get(rep, &format!("/api/orders?organizationId={}", b.id)).await.1).is_empty());
    assert_eq!(ids(&app.get(rep, "/api/organizations").await.1), [a.id]);

    // Đại diện không tạo, không sửa đơn hay doanh nghiệp của chính mình.
    let body = order_body(&a, shop.class.class_id, 1);
    assert_eq!(app.post_keyed(rep, "/api/orders", Uuid::new_v4(), body).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.put(rep, &format!("/api/orders/{mine}"), update).await.0, StatusCode::NOT_FOUND);
    let body = json!({ "name": "Mới", "taxCode": null });
    assert_eq!(app.post(rep, "/api/organizations", Some(body)).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.get(rep, &format!("/api/orders/{mine}/report.xlsx")).await.0, StatusCode::OK);

    // Tài chính thấy hết nhưng không đặt người đại diện.
    assert_eq!(ids(&app.get(&shop.finance, "/api/orders").await.1).len(), 2);
    assert_eq!(app.get(&shop.finance, &order).await.0, StatusCode::OK);
    let body = json!({ "people": [] });
    let path = format!("{company_path}/representatives");
    assert_eq!(app.put(&shop.finance, &path, body).await.0, StatusCode::NOT_FOUND);

    // Người ngoài không vai trò gì.
    let outsider = app.user().await;
    assert_eq!(app.get(&outsider, &order).await.0, StatusCode::NOT_FOUND);
    assert!(ids(&app.get(&outsider, "/api/orders").await.1).is_empty());
}
