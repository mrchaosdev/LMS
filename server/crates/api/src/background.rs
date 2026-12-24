//! Tác vụ nền chạy trong mọi bản ứng dụng; `skip locked` chia việc giữa các bản.
use std::time::Duration;

use lms_store::{PgPool, StoreError, grading};
use tokio::{task::JoinHandle, time::MissedTickBehavior};

use crate::AppState;

const BATCH: i64 = 500;

pub fn spawn_background(state: AppState) -> JoinHandle<()> {
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(2));
        tick.set_missed_tick_behavior(MissedTickBehavior::Delay);
        loop {
            tick.tick().await;
            if let Err(e) = submit_expired(&state.pool).await {
                tracing::error!(error = %e, "không đọc được lượt thi quá hạn");
            }
        }
    })
}

async fn submit_expired(pool: &PgPool) -> Result<(), StoreError> {
    for id in grading::expired(pool, BATCH).await? {
        // Một lượt hỏng không được chặn các lượt sau.
        if let Err(e) = grading::auto_submit(pool, id).await {
            tracing::error!(attempt = %id, error = %e, "không tự nộp được lượt thi");
        }
    }
    Ok(())
}
