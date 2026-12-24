//! Nhật ký chỉ thêm. Gọi `record` trong cùng transaction với thay đổi.
use serde_json::Value;
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, account::require_admin};

/// `detail` không được chứa email, họ tên, token.
pub async fn record(
    db: &mut PgConnection,
    actor_id: Option<Uuid>,
    organization_id: Option<Uuid>,
    action: &str,
    entity: &str,
    entity_id: &str,
    detail: Value,
) -> Result<(), StoreError> {
    sqlx::query(
        "insert into audit_log (actor_id, organization_id, action, entity, entity_id, detail)
         values ($1, $2, $3, $4, $5, $6)",
    )
    .bind(actor_id)
    .bind(organization_id)
    .bind(action)
    .bind(entity)
    .bind(entity_id)
    .bind(detail)
    .execute(db)
    .await?;
    Ok(())
}

/// Mới nhất trước, chỉ quản trị. `before` là id dòng cuối của trang trước.
pub async fn list(pool: &PgPool, actor: Uuid, before: Option<i64>, limit: i64) -> Result<Vec<Value>, StoreError> {
    require_admin(&mut *pool.acquire().await?, actor).await?;
    Ok(sqlx::query_scalar(
        r#"select jsonb_build_object(
             'id', a.id, 'at', to_char(a.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
             'actorName', u.full_name, 'action', a.action, 'entity', a.entity,
             'entityId', a.entity_id, 'detail', a.detail)
           from audit_log a left join users u on u.id = a.actor_id
           where $1::bigint is null or a.id < $1
           order by a.id desc limit $2"#,
    )
    .bind(before)
    .bind(limit)
    .fetch_all(pool)
    .await?)
}
