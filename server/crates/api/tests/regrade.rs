//! Yêu cầu và phúc khảo: đổi điểm có lịch sử, chưa đạt thành đạt cấp chứng chỉ đúng một lần.
mod support;

use axum::http::StatusCode;
use serde_json::json;
use support::{TestApp, classroom::{count, staff}, coursework::{Coursework, coursework, grade, join, submit}};

/// Học viên bị chấm chưa đạt, đã công bố chưa đạt, và yêu cầu phúc khảo đang mở.
async fn appealed(app: &TestApp, work: &Coursework) -> (support::classroom::Learner, String, String) {
    let who = join(app, work).await;
    let sent = submit(app, work, &who).await;
    assert_eq!(grade(app, work, &sent, 3).await.0, StatusCode::OK);
    sqlx::query("insert into decisions (enrollment_id, passed, released_by) values ($1, false, $2)")
        .bind(who.enrollment)
        .bind(work.coordinator.id)
        .execute(&app.pool)
        .await
        .expect("công bố chưa đạt");
    let requests = format!("/api/enrollments/{}/requests", who.enrollment);
    let body = json!({ "kind": "assignment", "targetId": sent, "reason": "xin chấm lại giúp em" });
    let (status, request) = app.post(&who.user, &requests, Some(body.clone())).await;
    assert_eq!(status, StatusCode::CREATED);
    assert_eq!(app.post(&who.user, &requests, Some(body)).await.0, StatusCode::CONFLICT);
    let decision = format!("/api/requests/{}/decision", request["id"].as_str().expect("yêu cầu"));
    (who, decision, sent)
}

#[tokio::test]
async fn an_accepted_appeal_flips_the_result_once() {
    let app = TestApp::new().await;
    let work = coursework(&app).await;
    let (who, decision, _) = appealed(&app, &work).await;
    let admin = staff(&app, "admin").await;

    let worse = json!({ "accept": true, "response": "", "scores": { "r1": 1 } });
    assert_eq!(app.post(&work.coordinator, &decision, Some(worse)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    let better = json!({ "accept": true, "response": "đã chấm lại", "scores": { "r1": 9 } });
    let (first, second) = tokio::join!(
        app.post(&work.coordinator, &decision, Some(better.clone())),
        app.post(&admin, &decision, Some(better)),
    );
    let mut got = [first.0, second.0];
    got.sort_unstable();
    assert_eq!(got, [StatusCode::OK, StatusCode::CONFLICT]);

    for table in ["certificates", "grade_changes", "decision_history"] {
        let sql = match table {
            "certificates" => "select count(*) from certificates",
            "grade_changes" => "select count(*) from grade_changes",
            _ => "select count(*) from decision_history",
        };
        assert_eq!(count(&app, sql).await, 1, "{table}");
    }
    let passed: bool = sqlx::query_scalar("select passed from decisions where enrollment_id = $1")
        .bind(who.enrollment)
        .fetch_one(&app.pool)
        .await
        .expect("kết quả");
    assert!(passed);
}

#[tokio::test]
async fn only_an_uninvolved_coordinator_decides() {
    let app = TestApp::new().await;
    let work = coursework(&app).await;
    let (who, decision, _) = appealed(&app, &work).await;
    let reject = json!({ "accept": false, "response": "giữ nguyên" });
    let stranger = staff(&app, "coordinator").await;
    assert_eq!(app.post(&stranger, &decision, Some(reject.clone())).await.0, StatusCode::NOT_FOUND);
    assert_eq!(app.post(&who.user, &decision, Some(reject.clone())).await.0, StatusCode::NOT_FOUND);
    // Người đã chấm, dù nay là điều phối viên của lớp.
    sqlx::query("insert into memberships (user_id, role) values ($1, 'coordinator')")
        .bind(work.instructor.id)
        .execute(&app.pool)
        .await
        .expect("thêm vai trò");
    sqlx::query("update class_staff set role = 'coordinator' where user_id = $1")
        .bind(work.instructor.id)
        .execute(&app.pool)
        .await
        .expect("đổi vai");
    assert_eq!(app.post(&work.instructor, &decision, Some(reject.clone())).await.0, StatusCode::FORBIDDEN);
    let silent = json!({ "accept": false, "response": "" });
    assert_eq!(app.post(&work.coordinator, &decision, Some(silent)).await.0, StatusCode::UNPROCESSABLE_ENTITY);
    assert_eq!(app.post(&work.coordinator, &decision, Some(reject.clone())).await.0, StatusCode::OK);
    assert_eq!(app.post(&work.coordinator, &decision, Some(reject)).await.0, StatusCode::CONFLICT);
    assert_eq!(count(&app, "select count(*) from certificates").await, 0);
}
