//! Kho tệp của khóa. Chỉ chủ khóa và quản trị; học viên chỉ nhận liên kết qua bài học.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, audit, authoring};

pub struct NewAsset {
    pub kind: &'static str,
    pub file_name: String,
    pub mime: &'static str,
    pub bytes: i64,
    pub sha256: [u8; 32],
    pub prefix: String,
}

/// Kiểm trước khi nhận thân yêu cầu.
pub async fn require_manage(pool: &PgPool, actor: Uuid, course_id: Uuid) -> Result<(), StoreError> {
    authoring::require_course(&mut *pool.acquire().await?, actor, course_id).await
}

async fn view(db: &mut PgConnection, id: Uuid) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(concat!("select ", asset_json!(), " from assets a where a.id = $1"))
        .bind(id)
        .fetch_one(db)
        .await?)
}

async fn record(db: &mut PgConnection, actor: Uuid, action: &str, id: Uuid, course_id: Uuid) -> Result<(), StoreError> {
    let detail = json!({ "courseId": course_id });
    audit::record(db, Some(actor), None, action, "asset", &id.to_string(), detail).await
}

/// Cùng nội dung đã có thì trả tệp cũ (đang ẩn thì hiện lại) và `false`: tệp mới không được giữ.
pub async fn add(pool: &PgPool, actor: Uuid, course_id: Uuid, new: &NewAsset) -> Result<(Value, bool), StoreError> {
    let mut tx = pool.begin().await?;
    // Hai lần tải cùng nội dung xếp hàng ở đây.
    sqlx::query_scalar::<_, Uuid>(concat!(
        "select c.id from courses c where c.id = $2 and ",
        manages!(),
        " for no key update"
    ))
    .bind(actor)
    .bind(course_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    let held: Option<(Uuid, bool)> = sqlx::query_as(
        "select id, removed_at is not null from assets where course_id = $1 and sha256 = $2 order by created_at limit 1",
    )
    .bind(course_id)
    .bind(&new.sha256[..])
    .fetch_optional(&mut *tx)
    .await?;
    let (id, created) = match held {
        Some((id, hidden)) => {
            if hidden {
                sqlx::query("update assets set removed_at = null where id = $1").bind(id).execute(&mut *tx).await?;
                record(&mut tx, actor, "asset.restored", id, course_id).await?;
            }
            (id, false)
        }
        None => {
            let id: Uuid = sqlx::query_scalar(
                "insert into assets (course_id, kind, file_name, mime, bytes, sha256, storage_prefix, uploaded_by)
                 values ($1, $2::asset_kind, $3, $4, $5, $6, $7, $8) returning id",
            )
            .bind(course_id)
            .bind(new.kind)
            .bind(&new.file_name)
            .bind(new.mime)
            .bind(new.bytes)
            .bind(&new.sha256[..])
            .bind(&new.prefix)
            .bind(actor)
            .fetch_one(&mut *tx)
            .await?;
            record(&mut tx, actor, "asset.uploaded", id, course_id).await?;
            (id, true)
        }
    };
    let asset = view(&mut tx, id).await?;
    tx.commit().await?;
    Ok((asset, created))
}

/// Mới nhất trước, không gồm tệp đã ẩn.
pub async fn list(
    pool: &PgPool,
    actor: Uuid,
    course_id: Uuid,
    term: &str,
    kind: Option<&str>,
    page: Paging,
) -> Result<Value, StoreError> {
    require_manage(pool, actor, course_id).await?;
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select a.id, a.created_at from assets a where a.course_id = $1 and a.removed_at is null
               and ($3::text is null or a.kind::text = $3) and ",
            contains_text!("a.file_name", "$2")
        ),
        "created_at desc, id desc",
        concat!("(select ", asset_json!(), " from assets a where a.id = f.id)"),
        "$4",
        "$5"
    ))
    .bind(course_id)
    .bind(term)
    .bind(kind)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// Ẩn khỏi kho, bài đang dùng vẫn mở được. Trả số bài đang dùng.
pub async fn remove(pool: &PgPool, actor: Uuid, asset_id: Uuid) -> Result<i64, StoreError> {
    let mut tx = pool.begin().await?;
    let (course_id, hidden): (Uuid, bool) = sqlx::query_as(concat!(
        "select a.course_id, a.removed_at is not null from assets a join courses c on c.id = a.course_id
         where a.id = $2 and ",
        manages!(),
        " for update of a"
    ))
    .bind(actor)
    .bind(asset_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    if !hidden {
        sqlx::query("update assets set removed_at = now() where id = $1").bind(asset_id).execute(&mut *tx).await?;
        record(&mut tx, actor, "asset.removed", asset_id, course_id).await?;
    }
    let used: i64 = sqlx::query_scalar(
        "select count(distinct l.lineage_id) from lesson_assets a join lessons l on l.id = a.lesson_id
         where a.asset_id = $1",
    )
    .bind(asset_id)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(used)
}

#[derive(sqlx::FromRow)]
pub struct Served {
    pub kind: String,
    pub mime: String,
    pub file_name: String,
}

/// Cho máy chủ nội dung. Quyền đã nằm trong chữ ký của liên kết.
pub async fn served(pool: &PgPool, prefix: &str) -> Result<Option<Served>, StoreError> {
    Ok(sqlx::query_as(
        "select kind::text as kind, mime, file_name from assets where storage_prefix = $1
         union all
         select 'document', mime, file_name from submission_files where storage_prefix = $1",
    )
        .bind(prefix)
        .fetch_optional(pool)
        .await?)
}
