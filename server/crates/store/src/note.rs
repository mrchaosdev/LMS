//! Ghi chú cá nhân. Mọi câu lọc theo chủ ghi chú: không ai khác đọc được, kể cả quản trị.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, audit};

const MAX_PER_LESSON: i64 = 500;

/// Ghi danh còn mở được bài cùng dòng dõi với bài đã ghi (`$1` là chủ), mới nhất trước.
macro_rules! reopen {
    () => {
        "left join lateral (
           select e.id as enrollment_id, cur.id as lesson_id, v2.number
           from enrollments e join classes c on c.id = e.class_id
           join lessons cur on cur.version_id = c.version_id and cur.lineage_id = l.lineage_id
           join course_versions v2 on v2.id = c.version_id
           where e.user_id = $1 and e.withdrawn_at is null and c.cancelled_at is null
           order by (cur.id = l.id) desc, e.created_at desc limit 1) r on true"
    };
}

macro_rules! note_json {
    () => {
        concat!(
            "jsonb_build_object('id', n.id, 'enrollmentId', r.enrollment_id, 'lessonId', coalesce(r.lesson_id, l.id),
               'lessonTitle', l.title, 'courseTitle', co.title, 'blockId', n.block_id, 'atSeconds', n.at_seconds,
               'body', n.body, 'fromVersion', case when r.number <> v.number then v.number end,
               'createdAt', ",
            utc!("n.created_at"),
            ", 'updatedAt', ",
            utc!("n.updated_at"),
            ") from lesson_notes n
             join lessons l on l.id = n.lesson_id
             join course_versions v on v.id = l.version_id
             join courses co on co.id = v.course_id ",
            reopen!()
        )
    };
}

async fn view(db: &mut PgConnection, user_id: Uuid, note_id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!("select ", note_json!(), " where n.id = $2 and n.user_id = $1"))
        .bind(user_id)
        .bind(note_id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)
}

/// Bài `lesson_id` trong phiên bản của lớp đang ghi danh; trả dòng dõi và các khối. Hết hạn vẫn ghi chú được.
async fn own_lesson(
    db: &mut PgConnection,
    user_id: Uuid,
    enrollment_id: Uuid,
    lesson_id: Uuid,
) -> Result<(Uuid, Option<Value>), StoreError> {
    sqlx::query_as(
        "select l.lineage_id, l.blocks from enrollments e
         join classes c on c.id = e.class_id join lessons l on l.version_id = c.version_id
         where e.id = $2 and e.user_id = $1 and l.id = $3 and e.withdrawn_at is null
         for share of e",
    )
    .bind(user_id)
    .bind(enrollment_id)
    .bind(lesson_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

/// Theo chỗ trong bài, gồm cả ghi chú viết ở bản cũ của bài này.
pub async fn list_lesson(
    pool: &PgPool,
    user_id: Uuid,
    enrollment_id: Uuid,
    lesson_id: Uuid,
    page: Paging,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (lineage, blocks) = own_lesson(&mut tx, user_id, enrollment_id, lesson_id).await?;
    let order: Vec<String> = blocks
        .as_ref()
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|b| b["id"].as_str().map(str::to_owned))
        .collect();
    let found = sqlx::query_scalar(listing!(
        "select n.id, n.created_at, n.at_seconds, coalesce(array_position($3::text[], n.block_id), 0) as place
         from lesson_notes n join lessons l on l.id = n.lesson_id
         where n.user_id = $1 and l.lineage_id = $2",
        "place, at_seconds nulls first, created_at, id",
        concat!("(select ", note_json!(), " where n.id = f.id)"),
        "$4",
        "$5"
    ))
    .bind(user_id)
    .bind(lineage)
    .bind(order)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(found)
}

/// Mọi ghi chú của tôi, mới nhất trước.
pub async fn list_mine(
    pool: &PgPool,
    user_id: Uuid,
    term: &str,
    course_id: Option<Uuid>,
    page: Paging,
) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select n.id, n.created_at from lesson_notes n join lessons l on l.id = n.lesson_id
             join course_versions v on v.id = l.version_id
             where n.user_id = $1 and ($3::uuid is null or v.course_id = $3) and ",
            contains_text!("n.body", "$2")
        ),
        "created_at desc, id desc",
        concat!("(select ", note_json!(), " where n.id = f.id)"),
        "$4",
        "$5"
    ))
    .bind(user_id)
    .bind(term)
    .bind(course_id)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

async fn record(db: &mut PgConnection, user_id: Uuid, action: &str, note_id: Uuid) -> Result<(), StoreError> {
    audit::record(db, Some(user_id), None, action, "note", &note_id.to_string(), json!({})).await
}

pub async fn add(
    pool: &PgPool,
    user_id: Uuid,
    enrollment_id: Uuid,
    lesson_id: Uuid,
    body: &str,
    block_id: Option<&str>,
    at_seconds: Option<i32>,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (lineage, blocks) = own_lesson(&mut tx, user_id, enrollment_id, lesson_id).await?;
    let known = |id: &str| blocks.as_ref().and_then(Value::as_array).is_some_and(|b| b.iter().any(|b| b["id"] == id));
    if block_id.is_some_and(|id| !known(id)) {
        return Err(StoreError::Invalid { field: "blockId", message: "Bài không có khối này." });
    }
    // Đếm rồi ghi: khóa theo người và bài để hai lần thêm không cùng vượt giới hạn.
    sqlx::query("select pg_advisory_xact_lock(hashtextextended($1::text || $2::text, 0))")
        .bind(user_id)
        .bind(lineage)
        .execute(&mut *tx)
        .await?;
    let count: i64 = sqlx::query_scalar(
        "select count(*) from lesson_notes n join lessons l on l.id = n.lesson_id where n.user_id = $1 and l.lineage_id = $2",
    )
    .bind(user_id)
    .bind(lineage)
    .fetch_one(&mut *tx)
    .await?;
    if count >= MAX_PER_LESSON {
        return Err(StoreError::Invalid { field: "body", message: "Bài này đã đủ 500 ghi chú." });
    }
    let id: Uuid = sqlx::query_scalar(
        "insert into lesson_notes (user_id, lesson_id, block_id, at_seconds, body) values ($1, $2, $3, $4, $5) returning id",
    )
    .bind(user_id)
    .bind(lesson_id)
    .bind(block_id)
    .bind(at_seconds)
    .bind(body)
    .fetch_one(&mut *tx)
    .await?;
    record(&mut tx, user_id, "note.created", id).await?;
    let note = view(&mut tx, user_id, id).await?;
    tx.commit().await?;
    Ok(note)
}

pub async fn save(pool: &PgPool, user_id: Uuid, note_id: Uuid, body: &str) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let marked: bool =
        sqlx::query_scalar("select block_id is not null from lesson_notes where id = $2 and user_id = $1 for update")
            .bind(user_id)
            .bind(note_id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or(StoreError::NotFound)?;
    if !marked && body.trim().is_empty() {
        return Err(StoreError::Invalid { field: "body", message: "Ghi chú không gắn chỗ nào thì cần có chữ." });
    }
    sqlx::query("update lesson_notes set body = $3, updated_at = now() where id = $2 and user_id = $1")
        .bind(user_id)
        .bind(note_id)
        .bind(body)
        .execute(&mut *tx)
        .await?;
    record(&mut tx, user_id, "note.saved", note_id).await?;
    let note = view(&mut tx, user_id, note_id).await?;
    tx.commit().await?;
    Ok(note)
}

pub async fn delete(pool: &PgPool, user_id: Uuid, note_id: Uuid) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let gone = sqlx::query("delete from lesson_notes where id = $2 and user_id = $1")
        .bind(user_id)
        .bind(note_id)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    if gone == 0 {
        return Err(StoreError::NotFound);
    }
    record(&mut tx, user_id, "note.deleted", note_id).await?;
    tx.commit().await?;
    Ok(())
}
