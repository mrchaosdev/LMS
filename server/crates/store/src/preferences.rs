//! Tùy chọn hiển thị theo tài khoản.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, audit};

async fn view(db: &mut PgConnection, user_id: Uuid) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(
        "select jsonb_build_object('theme', coalesce(p.theme, 'system'), 'textSize', coalesce(p.text_size, 'normal'),
           'easyFont', coalesce(p.easy_font, false), 'welcomed', p.welcomed_at is not null)
         from (select $1::uuid as id) me left join user_preferences p on p.user_id = me.id",
    )
    .bind(user_id)
    .fetch_one(db)
    .await?)
}

pub async fn get(pool: &PgPool, user_id: Uuid) -> Result<Value, StoreError> {
    view(&mut *pool.acquire().await?, user_id).await
}

/// `welcomed` chỉ bật được.
pub async fn save(
    pool: &PgPool,
    user_id: Uuid,
    theme: &str,
    text_size: &str,
    easy_font: bool,
    welcomed: bool,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    sqlx::query(
        "insert into user_preferences (user_id, theme, text_size, easy_font, welcomed_at)
         values ($1, $2, $3, $4, case when $5 then now() end)
         on conflict (user_id) do update set theme = excluded.theme, text_size = excluded.text_size,
           easy_font = excluded.easy_font, welcomed_at = coalesce(user_preferences.welcomed_at, excluded.welcomed_at)",
    )
    .bind(user_id)
    .bind(theme)
    .bind(text_size)
    .bind(easy_font)
    .bind(welcomed)
    .execute(&mut *tx)
    .await?;
    audit::record(&mut tx, Some(user_id), None, "preferences.saved", "user", &user_id.to_string(), json!({})).await?;
    let view = view(&mut tx, user_id).await?;
    tx.commit().await?;
    Ok(view)
}
