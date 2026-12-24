//! Tác vụ nền chạy trong mọi bản ứng dụng; `skip locked` chia việc giữa các bản.
use std::time::Duration;

use lms_store::{PgPool, StoreError, grading, recertification, session, survey};
use tokio::{task::JoinHandle, time::{Interval, MissedTickBehavior}};

use crate::{AppState, jobs::run_jobs};

const BATCH: i64 = 500;
/// Số nhịp 2 giây giữa hai lần dọn dữ liệu quá hạn.
const PURGE_EVERY: u32 = 300;

pub fn spawn_background(state: AppState) -> JoinHandle<()> {
    // Hai vòng riêng: gửi hàng loạt thư chậm không được làm trễ việc nộp bài quá giờ.
    tokio::spawn(async move {
        tokio::join!(watch_exams(&state), work_queue(&state));
    })
}

fn ticker() -> Interval {
    let mut tick = tokio::time::interval(Duration::from_secs(2));
    tick.set_missed_tick_behavior(MissedTickBehavior::Delay);
    tick
}

async fn watch_exams(state: &AppState) {
    let mut tick = ticker();
    loop {
        tick.tick().await;
        if let Err(e) = submit_expired(&state.pool).await {
            tracing::error!(error = %e, "không đọc được lượt thi quá hạn");
        }
    }
}

async fn work_queue(state: &AppState) {
    let mut tick = ticker();
    let mut round = 0u32;
    loop {
        tick.tick().await;
        if round.is_multiple_of(PURGE_EVERY)
            && let Err(e) = enqueue_reminders(&state.pool).await
        {
            tracing::error!(error = %e, "không xếp được thư nhắc");
        }
        if let Err(e) = run_jobs(state).await {
            tracing::error!(error = %e, "không chạy được hàng việc");
        }
        if round.is_multiple_of(PURGE_EVERY)
            && let Err(e) = session::purge_expired(&state.pool).await
        {
            tracing::error!(error = %e, "không dọn được dữ liệu quá hạn");
        }
        round = round.wrapping_add(1);
    }
}

/// Xếp thư nhắc tái chứng nhận và khảo sát đến hạn. Trả số thư đã xếp.
pub async fn enqueue_reminders(pool: &PgPool) -> Result<u64, StoreError> {
    Ok(recertification::enqueue_due(pool).await? + survey::enqueue_reminders(pool).await?)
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
