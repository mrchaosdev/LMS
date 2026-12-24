//! Nhật ký chỉ thêm. Gọi `record` trong cùng transaction với thay đổi.
use serde_json::Value;
use sqlx::{PgConnection, PgPool};
use time::Date;
use uuid::Uuid;

use crate::{Paging, StoreError, account::require_admin};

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

/// `from` và `to` là ngày theo giờ Việt Nam, gồm cả hai đầu.
pub struct Filter<'a> {
    pub term: &'a str,
    pub action: Option<&'a str>,
    pub from: Option<Date>,
    pub to: Option<Date>,
}

/// Bộ lọc dùng chung: `$1` từ khóa, `$2` hành động, `$3` từ ngày, `$4` tới ngày.
macro_rules! audit_filtered {
    () => {
        concat!(
            "select a.id, a.at, u.full_name, a.action, a.entity, a.entity_id, a.detail
             from audit_log a left join users u on u.id = a.actor_id
             where ($2::text is null or a.action = $2)
               and ($3::date is null or a.at >= $3::date::timestamp at time zone 'Asia/Ho_Chi_Minh')
               and ($4::date is null or a.at < ($4::date + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
               and ",
            contains_text!("concat_ws(' ', u.full_name, a.action, a.entity, a.entity_id)", "$1")
        )
    };
}

/// Các ô chữ của một bản xuất.
pub type Rows = Vec<Vec<Option<String>>>;
const EXPORT_MAX: usize = 50_000;
/// Đọc dư một dòng để biết đã vượt.
pub(crate) const EXPORT_FETCH: i64 = 50_001;

/// Vượt giới hạn thì `TooManyRows`; không thì ghi nhật ký lượt xuất. Không ghi từ khóa lọc: có thể là tên người.
pub(crate) async fn exported(pool: &PgPool, actor: Uuid, what: &str, rows: Rows) -> Result<Rows, StoreError> {
    if rows.len() > EXPORT_MAX {
        return Err(StoreError::TooManyRows);
    }
    let detail = serde_json::json!({ "rows": rows.len() });
    record(&mut *pool.acquire().await?, Some(actor), None, "data.exported", "export", what, detail).await?;
    Ok(rows)
}

/// Cột: thời điểm, người làm, hành động, đối tượng, mã, chi tiết. Điểm không xuất ra vì có thể chưa công bố.
pub async fn export(pool: &PgPool, actor: Uuid, filter: &Filter<'_>) -> Result<Rows, StoreError> {
    require_admin(&mut *pool.acquire().await?, actor).await?;
    let rows = sqlx::query_scalar(concat!(
        "select array[to_char(f.at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI:SS'), f.full_name, f.action,
                f.entity, f.entity_id, (f.detail - 'score' - 'maxScore')::text]
         from (",
        audit_filtered!(),
        ") f order by f.at desc, f.id desc limit $5"
    ))
    .bind(filter.term)
    .bind(filter.action)
    .bind(filter.from)
    .bind(filter.to)
    .bind(EXPORT_FETCH)
    .fetch_all(pool)
    .await?;
    exported(pool, actor, "audit", rows).await
}

/// Mới nhất trước, chỉ quản trị.
pub async fn list(pool: &PgPool, actor: Uuid, filter: &Filter<'_>, page: Paging) -> Result<Value, StoreError> {
    require_admin(&mut *pool.acquire().await?, actor).await?;
    Ok(sqlx::query_scalar(listing!(
        audit_filtered!(),
        "at desc, id desc",
        concat!(
            "jsonb_build_object('id', f.id, 'at', ",
            utc!("f.at"),
            ", 'actorName', f.full_name, 'action', f.action, 'entity', f.entity,
               'entityId', f.entity_id, 'detail', f.detail)"
        ),
        "$5",
        "$6"
    ))
    .bind(filter.term)
    .bind(filter.action)
    .bind(filter.from)
    .bind(filter.to)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}
