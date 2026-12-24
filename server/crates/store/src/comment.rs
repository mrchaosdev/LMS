//! Góp ý khi duyệt. Ai xem được bản thì đọc, góp ý và đánh dấu được.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, audit, authoring};

/// `ReviewComment` của dòng `r`.
macro_rules! comment_json {
    () => {
        concat!(
            "jsonb_build_object('id', r.id, 'body', r.body,
               'author', (select u.full_name from users u where u.id = r.author_id), 'createdAt', ",
            utc!("r.created_at"),
            ", 'lessonId', r.lesson_id, 'lessonTitle', (select l.title from lessons l where l.id = r.lesson_id),
               'resolvedAt', ",
            utc!("r.resolved_at"),
            ", 'resolvedBy', (select u.full_name from users u where u.id = r.resolved_by))"
        )
    };
}

async fn one(db: &mut PgConnection, comment_id: Uuid) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(concat!("select ", comment_json!(), " from review_comments r where r.id = $1"))
        .bind(comment_id)
        .fetch_one(db)
        .await?)
}

/// Cũ trước.
pub async fn list(pool: &PgPool, actor: Uuid, version_id: Uuid, open: bool, page: Paging) -> Result<Value, StoreError> {
    authoring::read(&mut *pool.acquire().await?, actor, version_id).await?;
    Ok(sqlx::query_scalar(listing!(
        "select r.id, r.created_at from review_comments r
         where r.version_id = $1 and (not $2 or r.resolved_at is null)",
        "created_at, id",
        concat!("(select ", comment_json!(), " from review_comments r where r.id = f.id)"),
        "$3",
        "$4"
    ))
    .bind(version_id)
    .bind(open)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

pub async fn add(
    pool: &PgPool,
    actor: Uuid,
    version_id: Uuid,
    lesson_id: Option<Uuid>,
    body: &str,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    // Khóa bản: xuất bản không lọt qua giữa lúc đang thêm góp ý.
    authoring::lock(&mut tx, actor, version_id).await?;
    if let Some(lesson_id) = lesson_id
        && authoring::version_of_lesson(&mut tx, lesson_id).await.ok() != Some(version_id)
    {
        return Err(StoreError::Invalid { field: "lessonId", message: "Bài không thuộc bản này." });
    }
    let id: Uuid = sqlx::query_scalar(
        "insert into review_comments (version_id, lesson_id, author_id, body) values ($1, $2, $3, $4) returning id",
    )
    .bind(version_id)
    .bind(lesson_id)
    .bind(actor)
    .bind(body)
    .fetch_one(&mut *tx)
    .await?;
    let detail = json!({ "versionId": version_id });
    audit::record(&mut tx, Some(actor), None, "review_comment.added", "review_comment", &id.to_string(), detail).await?;
    let view = one(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}

pub async fn resolve(pool: &PgPool, actor: Uuid, comment_id: Uuid, resolved: bool) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let version_id: Uuid = sqlx::query_scalar("select version_id from review_comments where id = $1")
        .bind(comment_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(StoreError::NotFound)?;
    authoring::lock(&mut tx, actor, version_id).await?;
    let changed = sqlx::query(
        "update review_comments set resolved_at = case when $2 then now() end,
                resolved_by = case when $2 then $3::uuid end
         where id = $1 and (resolved_at is not null) <> $2",
    )
    .bind(comment_id)
    .bind(resolved)
    .bind(actor)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if changed > 0 {
        let detail = json!({ "versionId": version_id, "resolved": resolved });
        let entity = comment_id.to_string();
        audit::record(&mut tx, Some(actor), None, "review_comment.resolved", "review_comment", &entity, detail).await?;
    }
    let view = one(&mut tx, comment_id).await?;
    tx.commit().await?;
    Ok(view)
}
