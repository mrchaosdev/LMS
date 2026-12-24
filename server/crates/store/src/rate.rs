//! Bộ đếm theo cửa sổ thời gian. Khóa là SHA-256 của mục đích và đối tượng, không lưu giá trị gốc.
use sqlx::PgPool;

use crate::StoreError;

/// Cộng một lượt và trả số lượt trong cửa sổ hiện tại. Đối tượng không phân biệt hoa thường.
pub async fn hit(pool: &PgPool, purpose: &str, subject: &str, window_seconds: i32) -> Result<i32, StoreError> {
    Ok(sqlx::query_scalar(
        "insert into rate_limits as r (key)
         values (sha256(convert_to($1 || ':' || lower($2), 'UTF8')))
         on conflict (key) do update set
           hits = case when r.window_start <= now() - make_interval(secs => $3) then 1
                       else least(r.hits, 1000000) + 1 end,
           window_start = case when r.window_start <= now() - make_interval(secs => $3) then now()
                               else r.window_start end
         returning hits",
    )
    .bind(purpose)
    .bind(subject)
    .bind(window_seconds)
    .fetch_one(pool)
    .await?)
}

/// Trả lại một lượt đã giữ trước, khi lần thử hóa ra đúng.
pub async fn refund(pool: &PgPool, purpose: &str, subject: &str) -> Result<(), StoreError> {
    let lowered = sqlx::query(
        "update rate_limits set hits = hits - 1
         where key = sha256(convert_to($1 || ':' || lower($2), 'UTF8')) and hits > 1",
    )
    .bind(purpose)
    .bind(subject)
    .execute(pool)
    .await?
    .rows_affected();
    // `hits` luôn dương: lượt cuối cùng thì xóa dòng.
    if lowered == 0 {
        sqlx::query("delete from rate_limits where key = sha256(convert_to($1 || ':' || lower($2), 'UTF8')) and hits = 1")
            .bind(purpose)
            .bind(subject)
            .execute(pool)
            .await?;
    }
    Ok(())
}

pub async fn clear(pool: &PgPool, purpose: &str, subject: &str) -> Result<(), StoreError> {
    sqlx::query("delete from rate_limits where key = sha256(convert_to($1 || ':' || lower($2), 'UTF8'))")
        .bind(purpose)
        .bind(subject)
        .execute(pool)
        .await?;
    Ok(())
}
