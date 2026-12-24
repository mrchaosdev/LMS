//! Danh sách chờ, khảo sát ẩn danh, cấp lại chứng chỉ và quyền truy cập chéo.
mod support;

use axum::http::{Method, StatusCode};
use serde_json::{Value, json};
use support::{
    ORIGIN, TestApp,
    classroom::{Classroom, Learner, classroom, count, learner, ready_learner, release_of, staff},
};

async fn set_capacity(app: &TestApp, room: &Classroom, capacity: i32) {
    sqlx::query("update classes set capacity = $2 where id = $1")
        .bind(room.class_id)
        .bind(capacity)
        .execute(&app.pool)
        .await
        .expect("đổi sĩ số");
}

fn person(n: u32) -> Value {
    json!({ "email": format!("cho{n}@example.test"), "fullName": format!("Người chờ {n}") })
}

#[tokio::test]
async fn waitlist_never_exceeds_capacity() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    set_capacity(&app, &room, 2).await;
    let list = room.path("/waitlist");
    for n in 1..=4 {
        assert_eq!(app.post(&room.coordinator, &list, Some(person(n))).await.0, StatusCode::CREATED);
    }
    // Đang chờ rồi: trả chỗ cũ.
    let (status, entry) = app.post(&room.coordinator, &list, Some(person(1))).await;
    assert_eq!((status, entry["position"].as_i64()), (StatusCode::OK, Some(1)));
    let other = staff(&app, "coordinator").await;
    assert_eq!(app.get(&other, &list).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.post(&room.instructor, &list, Some(person(9))).await.0, StatusCode::NOT_FOUND);
    let bad = json!({ "email": "sai", "fullName": "A" });
    assert_eq!(app.post(&room.coordinator, &list, Some(bad)).await.0, StatusCode::UNPROCESSABLE_ENTITY);

    let enroll = room.path("/waitlist/enrollment");
    let (status, problem) = app.post(&room.coordinator, &enroll, Some(json!({ "count": 3 }))).await;
    assert_eq!((status, problem["code"].as_str()), (StatusCode::CONFLICT, Some("class_full")));
    assert_eq!(count(&app, "select count(*) from enrollments").await, 0);

    let two = json!({ "count": 2 });
    let (first, second) = tokio::join!(
        app.post(&room.coordinator, &enroll, Some(two.clone())),
        app.post(&room.coordinator, &enroll, Some(two))
    );
    let statuses = [first.0, second.0];
    assert!(statuses.contains(&StatusCode::OK) && statuses.contains(&StatusCode::CONFLICT));
    assert_eq!(count(&app, "select count(*) from enrollments").await, 2);
    let (_, left) = app.get(&room.coordinator, &list).await;
    assert_eq!((left["total"].as_i64(), left["free"].as_i64()), (Some(2), Some(0)));

    let entry = format!("/api/waitlist/{}", left["items"][0]["id"].as_str().expect("mã"));
    let remove = async |cookie: &str| app.send(Method::DELETE, &entry, Some(cookie), Some(ORIGIN), None).await.0;
    assert_eq!(remove(&other.cookie).await, StatusCode::NOT_FOUND);
    assert_eq!(remove(&room.coordinator.cookie).await, StatusCode::NO_CONTENT);
    assert_eq!(remove(&room.coordinator.cookie).await, StatusCode::CONFLICT);
}

fn survey(who: &Learner) -> String {
    format!("/api/enrollments/{}/survey", who.enrollment)
}

fn answers(comment: &str) -> Value {
    json!({ "content": 5, "instructor": 4, "organisation": 3, "usefulness": 4, "recommend": 9, "comment": comment })
}

#[tokio::test]
async fn survey_stays_anonymous() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let mut learners = Vec::new();
    for _ in 0..5 {
        learners.push(learner(&app, &room).await);
    }
    let first = &learners[0];
    // Chưa mở.
    assert_eq!(app.post(&first.user, &survey(first), Some(answers("sớm"))).await.0, StatusCode::CONFLICT);
    sqlx::query("update classes set starts_on = current_date - 10, ends_on = current_date - 5 where id = $1")
        .bind(room.class_id)
        .execute(&app.pool)
        .await
        .expect("kết thúc lớp");
    assert_eq!(lms_api::enqueue_reminders(&app.pool).await.expect("nhắc"), 5);
    assert_eq!(lms_api::enqueue_reminders(&app.pool).await.expect("nhắc"), 0);

    let results = room.path("/survey");
    for who in &learners[..4] {
        assert_eq!(app.post(&who.user, &survey(who), Some(answers("ý kiến"))).await.0, StatusCode::NO_CONTENT);
    }
    assert_eq!(app.post(&first.user, &survey(first), Some(answers("lần hai"))).await.0, StatusCode::CONFLICT);
    assert_eq!(app.get(&learners[1].user, &survey(first)).await.0, StatusCode::NOT_FOUND);
    let (_, few) = app.get(&room.instructor, &results).await;
    assert_eq!((few["answered"].as_i64(), &few["averages"]), (Some(4), &Value::Null));
    assert_eq!(few["comments"]["items"], json!([]));

    let last = &learners[4];
    assert_eq!(app.post(&last.user, &survey(last), Some(answers("đủ năm"))).await.0, StatusCode::NO_CONTENT);
    let (_, full) = app.get(&room.instructor, &results).await;
    assert_eq!((full["invited"].as_i64(), full["comments"]["total"].as_i64()), (Some(5), Some(5)));
    assert_eq!(app.get(&first.user, &results).await.0, StatusCode::NOT_FOUND);
    let traces = "select count(*) from audit_log where detail::text like '%ý kiến%' or action like 'survey.answer%'";
    assert_eq!(count(&app, traces).await, 0);
}

#[tokio::test]
async fn reissue_keeps_expiry_and_checks_access() {
    let app = TestApp::new().await;
    let room = classroom(&app, false).await;
    let who = ready_learner(&app, &room).await;
    let release = room.path("/release");
    assert_eq!(app.post(&room.coordinator, &release, Some(release_of(&[&who]))).await.0, StatusCode::OK);
    let code: String = sqlx::query_scalar("select public_code from certificates").fetch_one(&app.pool).await.expect("mã");
    let reissue = format!("/api/certificates/{code}/reissue");
    let body = json!({ "fullName": "Tên Đúng", "reason": "Sai chính tả họ tên" });

    assert_eq!(app.post(&who.user, &reissue, Some(body.clone())).await.0, StatusCode::NOT_FOUND);
    let other = staff(&app, "coordinator").await;
    assert_eq!(app.post(&other, &reissue, Some(body.clone())).await.0, StatusCode::NOT_FOUND);
    let (status, fresh) = app.post(&room.coordinator, &reissue, Some(body.clone())).await;
    assert_eq!((status, fresh["fullName"].as_str()), (StatusCode::CREATED, Some("Tên Đúng")));
    assert_eq!(app.post(&room.coordinator, &reissue, Some(body)).await.0, StatusCode::CONFLICT);
    let kept = "select count(*) from certificates old join certificates new on new.id = old.replaced_by
                where old.status = 'replaced' and new.status = 'valid'
                  and new.expires_on is not distinct from old.expires_on";
    assert_eq!(count(&app, kept).await, 1);

    // Hồ sơ của người khác chỉ quản trị xem được.
    let transcript = format!("/api/admin/users/{}/transcript", who.user.id);
    assert_eq!(app.get(&room.coordinator, &transcript).await.0, StatusCode::NOT_FOUND);
    let admin = staff(&app, "admin").await;
    let (status, seen) = app.get(&admin, &transcript).await;
    assert_eq!((status, seen["totals"]["passed"].as_i64()), (StatusCode::OK, Some(1)));
    let (_, own) = app.get(&who.user, "/api/me/transcript").await;
    assert_eq!(own["items"][0]["certificate"]["status"], "valid");
}
