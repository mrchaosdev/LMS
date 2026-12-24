//! Đề bài nộp trong bản nháp. Quyền đọc và sửa như bài học.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, audit, authoring};

/// Đã qua kiểm ở `api`.
pub struct AssignmentInput {
    pub title: String,
    pub instructions: Value,
    pub template_id: Option<Uuid>,
    pub rubric: Value,
    pub pass_percent: i32,
    pub max_submissions: i32,
    pub due_days: Option<i32>,
    pub peer_reviews: i32,
}

/// `AssignmentDraft`; `template` còn `prefix` để `api` ký liên kết.
async fn view(db: &mut PgConnection, id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!(
        "select jsonb_build_object('id', t.id, 'versionId', t.version_id, 'rowVersion', t.row_version,
           'title', t.title, 'instructions', t.instructions, 'rubric', t.rubric, 'passPercent', t.pass_percent,
           'maxSubmissions', t.max_submissions, 'dueDays', t.due_days, 'peerReviews', t.peer_reviews,
           'template', (select ",
        asset_json!(),
        " from assets a where a.id = t.template_id))
         from assignments t where t.id = $1"
    ))
    .bind(id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

async fn version_of(db: &mut PgConnection, id: Uuid) -> Result<Uuid, StoreError> {
    sqlx::query_scalar("select version_id from assignments where id = $1")
        .bind(id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)
}

pub async fn get(pool: &PgPool, actor: Uuid, id: Uuid) -> Result<Value, StoreError> {
    let mut db = pool.acquire().await?;
    let version_id = version_of(&mut db, id).await?;
    authoring::read(&mut db, actor, version_id).await?;
    view(&mut db, id).await
}

async fn record(db: &mut PgConnection, actor: Uuid, action: &str, id: Uuid, version_id: Uuid) -> Result<(), StoreError> {
    let detail = json!({ "versionId": version_id });
    audit::record(db, Some(actor), None, action, "assignment", &id.to_string(), detail).await
}

pub async fn add(pool: &PgPool, actor: Uuid, version_id: Uuid, title: &str) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    authoring::editable(&mut tx, actor, version_id).await?;
    let id: Uuid = sqlx::query_scalar("insert into assignments (version_id, title) values ($1, $2) returning id")
        .bind(version_id)
        .bind(title)
        .fetch_one(&mut *tx)
        .await?;
    record(&mut tx, actor, "assignment.added", id, version_id).await?;
    let view = view(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}

pub async fn save(
    pool: &PgPool,
    actor: Uuid,
    id: Uuid,
    row_version: i32,
    new: &AssignmentInput,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let version_id = version_of(&mut tx, id).await?;
    let version = authoring::editable(&mut tx, actor, version_id).await?;
    if let Some(template) = new.template_id {
        // Tệp đang gắn được giữ lại dù đã ẩn khỏi kho.
        let usable: bool = sqlx::query_scalar(
            "select exists (select 1 from assets a where a.id = $1 and a.course_id = $2 and a.kind = 'document'
               and (a.removed_at is null or exists (select 1 from assignments t where t.id = $3 and t.template_id = a.id)))",
        )
        .bind(template)
        .bind(version.course_id)
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
        if !usable {
            return Err(StoreError::Invalid { field: "templateId", message: "Tệp mẫu phải là tài liệu của khóa này." });
        }
    }
    let updated = sqlx::query(
        "update assignments set title = $3, instructions = $4, template_id = $5, rubric = $6, pass_percent = $7,
                max_submissions = $8, due_days = $9, peer_reviews = $10, row_version = row_version + 1
         where id = $1 and row_version = $2",
    )
    .bind(id)
    .bind(row_version)
    .bind(&new.title)
    .bind(&new.instructions)
    .bind(new.template_id)
    .bind(&new.rubric)
    .bind(new.pass_percent)
    .bind(new.max_submissions)
    .bind(new.due_days)
    .bind(new.peer_reviews)
    .execute(&mut *tx)
    .await?;
    if updated.rows_affected() == 0 {
        return Err(StoreError::Conflict);
    }
    record(&mut tx, actor, "assignment.saved", id, version_id).await?;
    let view = view(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}

/// Đang có điều kiện trỏ tới thì `InUse`.
pub async fn delete(pool: &PgPool, actor: Uuid, id: Uuid) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let version_id = version_of(&mut tx, id).await?;
    authoring::editable(&mut tx, actor, version_id).await?;
    let used: bool = sqlx::query_scalar(
        "select exists (select 1 from criteria where version_id = $1 and config->>'assignmentId' = $2::uuid::text)",
    )
    .bind(version_id)
    .bind(id)
    .fetch_one(&mut *tx)
    .await?;
    if used {
        return Err(StoreError::InUse);
    }
    sqlx::query("delete from assignments where id = $1").bind(id).execute(&mut *tx).await?;
    record(&mut tx, actor, "assignment.deleted", id, version_id).await?;
    tx.commit().await?;
    Ok(())
}
