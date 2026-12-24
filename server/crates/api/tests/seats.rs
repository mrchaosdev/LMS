//! Gán chỗ, thư mời và sĩ số giữ cho đơn.
mod support;

use axum::http::{Method, StatusCode};
use serde_json::json;
use support::{TestApp, business::*, classroom::staff};
use uuid::Uuid;

const PASSWORD: &str = "mat-khau-du-dai-123";

#[tokio::test]
async fn two_requests_for_the_last_seat_give_it_to_exactly_one() {
    let app = TestApp::new().await;
    let shop = business(&app).await;
    let company = company(&app, &shop.finance, "A").await;
    let order = order(&app, &shop, &company, 1).await;
    let rep = &company.representative;
    let (one, two) = tokio::join!(assign(&app, rep, order, &["a@x.test"]), assign(&app, rep, order, &["b@x.test"]));
    let mut statuses = [one.0, two.0];
    statuses.sort_unstable();
    assert_eq!(statuses, [StatusCode::OK, StatusCode::CONFLICT]);
    let lost = if one.0 == StatusCode::OK { two.1 } else { one.1 };
    assert_eq!(lost["code"], "not_enough_seats");
}

#[tokio::test]
async fn assignment_is_all_or_nothing_and_safe_to_resend() {
    let app = TestApp::new().await;
    let shop = business(&app).await;
    let company = company(&app, &shop.finance, "A").await;
    let order = order(&app, &shop, &company, 2).await;
    let rep = &company.representative;
    let (status, problem) = assign(&app, rep, order, &["a@x.test", "b@x.test", "c@x.test"]).await;
    assert_eq!((status, &problem["code"]), (StatusCode::CONFLICT, &json!("not_enough_seats")));
    assert!(seats(&app, rep, order).await.iter().all(|s| s["state"] == "unassigned"));

    let (status, problem) = assign(&app, rep, order, &["a@x.test", "A@x.test"]).await;
    assert_eq!(status, StatusCode::UNPROCESSABLE_ENTITY);
    assert!(problem["fields"]["people.1"].is_string(), "{problem}");

    let path = format!("/api/orders/{order}/seats");
    let key = Uuid::new_v4();
    let body = people(&["a@x.test", "b@x.test"]);
    for _ in 0..2 {
        let (status, done) = app.post_keyed(rep, &path, key, body.clone()).await;
        assert_eq!((status, &done["assigned"]), (StatusCode::OK, &json!(2)));
    }
    let (status, problem) = app.post_keyed(rep, &path, key, people(&["c@x.test"])).await;
    assert_eq!((status, &problem["code"]), (StatusCode::CONFLICT, &json!("conflict")));
    assert_eq!(app.post(rep, &path, Some(body)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
}

#[tokio::test]
async fn an_invitation_works_once_and_a_learner_cannot_be_replaced() {
    let app = TestApp::new().await;
    let shop = business(&app).await;
    let company = company(&app, &shop.finance, "A").await;
    let order = order(&app, &shop, &company, 1).await;
    let rep = &company.representative;
    assert_eq!(assign(&app, rep, order, &["a@x.test"]).await.0, StatusCode::OK);
    let token = invitation_token(&app, "a@x.test").await;

    let (status, view) = guest(&app, "/api/invitations/lookup", json!({ "token": token })).await;
    assert_eq!((status, &view["needsPassword"]), (StatusCode::OK, &json!(true)), "{view}");
    let accept = "/api/invitations/accept";
    assert_eq!(guest(&app, accept, json!({ "token": token })).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let body = json!({ "token": token, "password": PASSWORD });
    assert_eq!(guest(&app, accept, body.clone()).await.0, StatusCode::NO_CONTENT);
    assert_eq!(guest(&app, accept, body).await.0, StatusCode::NOT_FOUND);

    let seat = seats(&app, rep, order).await.remove(0);
    assert_eq!(seat["state"], "learning");
    let path = format!("/api/seats/{}/assignee", id_of(&seat));
    let other = json!({ "email": "b@x.test", "fullName": "Người khác" });
    let (status, problem) = app.put(rep, &path, other).await;
    assert_eq!((status, &problem["code"]), (StatusCode::CONFLICT, &json!("seat_in_use")));
    let (status, _) = app.send(Method::DELETE, &path, Some(&rep.cookie), Some(support::ORIGIN), None).await;
    assert_eq!(status, StatusCode::CONFLICT);
}

#[tokio::test]
async fn an_open_order_holds_class_capacity() {
    let app = TestApp::new().await;
    let shop = business(&app).await;
    let company = company(&app, &shop.finance, "A").await;
    sqlx::query("update classes set capacity = 3 where id = $1")
        .bind(shop.class.class_id)
        .execute(&app.pool)
        .await
        .expect("đổi sĩ số");
    let order = order(&app, &shop, &company, 2).await;
    let body = order_body(&company, shop.class.class_id, 2);
    let (status, problem) = app.post_keyed(&shop.finance, "/api/orders", Uuid::new_v4(), body).await;
    assert_eq!((status, &problem["code"]), (StatusCode::CONFLICT, &json!("class_full")));

    let admin = staff(&app, "admin").await;
    let path = format!("/api/classes/{}/enrollments", shop.class.class_id);
    let two = json!({ "learners": [{ "email": "c@x.test", "fullName": "C" }, { "email": "d@x.test", "fullName": "D" }] });
    let (status, problem) = app.post(&admin, &path, Some(two.clone())).await;
    assert_eq!((status, &problem["code"]), (StatusCode::CONFLICT, &json!("class_full")));
    let (_, class) = app.get(&admin, &format!("/api/classes/{}", shop.class.class_id)).await;
    assert_eq!(class["counts"]["reserved"], 2);

    let cancel = json!({ "status": "cancelled", "reason": "Khách hủy hợp đồng" });
    assert_eq!(app.put(&shop.finance, &format!("/api/orders/{order}/status"), cancel).await.0, StatusCode::OK);
    assert_eq!(app.post(&admin, &path, Some(two)).await.0, StatusCode::OK);
}

#[tokio::test]
async fn cancelling_an_order_voids_its_invitations() {
    let app = TestApp::new().await;
    let shop = business(&app).await;
    let company = company(&app, &shop.finance, "A").await;
    let order = order(&app, &shop, &company, 2).await;
    let rep = &company.representative;
    assert_eq!(assign(&app, rep, order, &["a@x.test"]).await.0, StatusCode::OK);
    let token = invitation_token(&app, "a@x.test").await;
    let cancel = json!({ "status": "cancelled", "reason": "Khách hủy hợp đồng" });
    assert_eq!(app.put(&shop.finance, &format!("/api/orders/{order}/status"), cancel).await.0, StatusCode::OK);
    let body = json!({ "token": token, "password": PASSWORD });
    assert_eq!(guest(&app, "/api/invitations/lookup", json!({ "token": token })).await.0, StatusCode::NOT_FOUND);
    assert_eq!(guest(&app, "/api/invitations/accept", body).await.0, StatusCode::NOT_FOUND);
    let (status, problem) = assign(&app, rep, order, &["b@x.test"]).await;
    assert_eq!((status, &problem["code"]), (StatusCode::CONFLICT, &json!("order_closed")));
}
