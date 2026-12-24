//! Tiến độ xem video. Trình duyệt chỉ gửi các đoạn vừa xem; máy chủ gộp và giới hạn theo giờ của mình.
use lms_domain::{play, video};
use serde_json::{Map, Value, json};
use sqlx::{PgConnection, PgPool, types::Json};
use uuid::Uuid;

use crate::{
    StoreError,
    learning::{self, Lock},
};

fn progress(watch: &play::Watch, position: i32, ranges: &[video::Range]) -> Value {
    json!({
        "positionSeconds": position, "watchedSeconds": video::seconds(ranges), "ranges": ranges,
        "done": watch.done(ranges),
    })
}

async fn saved(
    db: &mut PgConnection,
    enrollment_id: Uuid,
    lesson_id: Uuid,
    block_id: &str,
) -> Result<(i32, Vec<video::Range>), StoreError> {
    let found: Option<(i32, Json<Vec<video::Range>>)> = sqlx::query_as(
        "select v.position_seconds,
                coalesce((select jsonb_agg(jsonb_build_array(lower(r), upper(r)) order by lower(r))
                          from unnest(v.watched) r), '[]'::jsonb)
         from video_progress v where v.enrollment_id = $1 and v.lesson_id = $2 and v.block_id = $3",
    )
    .bind(enrollment_id)
    .bind(lesson_id)
    .bind(block_id)
    .fetch_optional(db)
    .await?;
    Ok(found.map_or_else(|| (0, Vec::new()), |(position, ranges)| (position, ranges.0)))
}

/// `LearnerLesson.videos`, khóa là mã khối.
pub(crate) async fn of_lesson(
    db: &mut PgConnection,
    enrollment_id: Uuid,
    lesson_id: Uuid,
    blocks: &[Value],
) -> Result<Map<String, Value>, StoreError> {
    let mut found = Map::new();
    for watch in blocks.iter().filter_map(play::watch) {
        let (position, ranges) = saved(db, enrollment_id, lesson_id, &watch.block_id).await?;
        found.insert(watch.block_id.clone(), progress(&watch, position, &ranges));
    }
    Ok(found)
}

/// Video chưa xem đủ, cho lúc hoàn thành bài.
pub(crate) async fn short_of(
    db: &mut PgConnection,
    enrollment_id: Uuid,
    lesson_id: Uuid,
    blocks: &[Value],
) -> Result<Vec<(String, &'static str)>, StoreError> {
    let mut found = Vec::new();
    for watch in blocks.iter().filter_map(play::watch).filter(|w| w.min_percent.is_some()) {
        let (_, ranges) = saved(db, enrollment_id, lesson_id, &watch.block_id).await?;
        if !watch.done(&ranges) {
            found.push((watch.block_id, "Cần xem thêm video này."));
        }
    }
    Ok(found)
}

/// `updated_at` là đồng hồ quỹ thời gian: mỗi giây mới được nhận đẩy nó tới nửa giây. Nhờ vậy tổng số giây
/// nhận được không quá (giờ đã trôi từ lần lưu đầu) × 2 + 15, gửi dồn bao nhiêu lần cũng vậy.
pub async fn save(
    pool: &PgPool,
    user_id: Uuid,
    enrollment_id: Uuid,
    lesson_id: Uuid,
    block_id: &str,
    position: i32,
    sent: &[video::Range],
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (_, blocks) = learning::lesson(&mut tx, user_id, enrollment_id, lesson_id, Lock::Share).await?;
    let watch = blocks
        .iter()
        .filter_map(play::watch)
        .find(|w| w.block_id == block_id)
        .ok_or(StoreError::NotFound)?;
    // Hai lần gửi cùng lúc xếp hàng ở đây, nếu không cả hai cùng hưởng một khoảng thời gian.
    let elapsed: i64 = {
        sqlx::query("insert into lesson_progress (enrollment_id, lesson_id) values ($1, $2) on conflict do nothing")
            .bind(enrollment_id)
            .bind(lesson_id)
            .execute(&mut *tx)
            .await?;
        sqlx::query_scalar::<_, i32>("select 1 from lesson_progress where enrollment_id = $1 and lesson_id = $2 for update")
            .bind(enrollment_id)
            .bind(lesson_id)
            .fetch_one(&mut *tx)
            .await?;
        sqlx::query_scalar(
            "select (extract(epoch from clock_timestamp() - coalesce(max(v.updated_at), clock_timestamp())) * 1000)::bigint
             from video_progress v where v.enrollment_id = $1 and v.lesson_id = $2 and v.block_id = $3",
        )
        .bind(enrollment_id)
        .bind(lesson_id)
        .bind(block_id)
        .fetch_one(&mut *tx)
        .await?
    };
    let (_, before) = saved(&mut tx, enrollment_id, lesson_id, block_id).await?;
    let limit = watch.duration.and_then(|d| i32::try_from(d).ok()).unwrap_or(video::MAX_SECOND);
    let sent: Vec<video::Range> = sent.iter().map(|&(from, to)| (from, to.min(limit))).collect();
    let ranges = video::watch(&before, &sent, elapsed);
    sqlx::query(
        "insert into video_progress (enrollment_id, lesson_id, block_id, position_seconds, watched, updated_at)
         select $1, $2, $3, $4,
                coalesce((select range_agg(int4range(r.f, r.t)) from unnest($5::int4[], $6::int4[]) r(f, t)),
                         '{}'::int4multirange), clock_timestamp() + make_interval(secs => $7::float8 / 2)
         on conflict (enrollment_id, lesson_id, block_id) do update
           set position_seconds = excluded.position_seconds, watched = excluded.watched,
               updated_at = video_progress.updated_at + make_interval(secs => $7::float8 / 2)",
    )
    .bind(enrollment_id)
    .bind(lesson_id)
    .bind(block_id)
    .bind(position.min(limit))
    .bind(ranges.iter().map(|r| r.0).collect::<Vec<_>>())
    .bind(ranges.iter().map(|r| r.1).collect::<Vec<_>>())
    .bind((video::seconds(&ranges) - video::seconds(&before)).max(0) as f64)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(progress(&watch, position.min(limit), &ranges))
}
