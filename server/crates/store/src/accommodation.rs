//! Thêm giờ thi. Điều phối viên của lớp và quản trị; không tự duyệt cho mình.
use serde_json::json;
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{
    StoreError, audit,
    staff::{self, Role},
};

async fn lock(db: &mut PgConnection, actor: Uuid, enrollment_id: Uuid) -> Result<(), StoreError> {
    let own: bool = sqlx::query_scalar(concat!(
        "select e.user_id = $1 from enrollments e where e.id = $2 and ",
        is_staff!("e.class_id", "and s.role = 'coordinator'")
    ))
    .bind(actor)
    .bind(enrollment_id)
    .fetch_optional(&mut *db)
    .await?
    .ok_or(StoreError::NotFound)?;
    if own {
        return Err(StoreError::Forbidden);
    }
    staff::lock_enrollment(db, actor, enrollment_id, Role::Coordinator).await?;
    Ok(())
}

/// Áp cho lượt mở sau lúc này.
pub async fn save(
    pool: &PgPool,
    actor: Uuid,
    enrollment_id: Uuid,
    extra_percent: i32,
    reason: &str,
) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    lock(&mut tx, actor, enrollment_id).await?;
    sqlx::query(
        "insert into accommodations (enrollment_id, extra_percent, reason, approved_by) values ($1, $2, $3, $4)
         on conflict (enrollment_id) do update set extra_percent = excluded.extra_percent, reason = excluded.reason,
             approved_by = excluded.approved_by, approved_at = now()",
    )
    .bind(enrollment_id)
    .bind(extra_percent)
    .bind(reason)
    .bind(actor)
    .execute(&mut *tx)
    .await?;
    // Lý do có thể nói về sức khỏe: không chép vào nhật ký.
    let detail = json!({ "extraPercent": extra_percent });
    audit::record(&mut tx, Some(actor), None, "accommodation.saved", "enrollment", &enrollment_id.to_string(), detail)
        .await?;
    tx.commit().await?;
    Ok(())
}

pub async fn remove(pool: &PgPool, actor: Uuid, enrollment_id: Uuid) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    lock(&mut tx, actor, enrollment_id).await?;
    let gone = sqlx::query("delete from accommodations where enrollment_id = $1")
        .bind(enrollment_id)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    if gone > 0 {
        let id = enrollment_id.to_string();
        audit::record(&mut tx, Some(actor), None, "accommodation.removed", "enrollment", &id, json!({})).await?;
    }
    tx.commit().await?;
    Ok(())
}
