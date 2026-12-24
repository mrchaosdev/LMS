//! Ngân hàng câu hỏi của khóa. Chỉ chủ khóa và quản trị.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, audit, authoring, idempotency};

/// Đã qua kiểm ở `api`.
pub struct Question {
    pub kind: String,
    pub topic: String,
    pub difficulty: i32,
    pub text: String,
    /// `[{id, text}]`.
    pub options: Value,
    /// Rỗng khi là câu tự luận.
    pub answer: Option<Value>,
    pub explanation: String,
}

pub struct Filter<'a> {
    pub term: &'a str,
    pub kind: Option<&'a str>,
    pub topic: Option<&'a str>,
    pub difficulty: Option<i32>,
    pub retired: bool,
}

async fn view(db: &mut PgConnection, id: Uuid) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(concat!("select ", bank_question!(), " from questions q where q.id = $1"))
        .bind(id)
        .fetch_one(db)
        .await?)
}

/// Mới nhất trước, kèm mọi chủ đề của khóa.
pub async fn list(
    pool: &PgPool,
    actor: Uuid,
    course_id: Uuid,
    filter: &Filter<'_>,
    page: Paging,
) -> Result<Value, StoreError> {
    authoring::require_course(&mut *pool.acquire().await?, actor, course_id).await?;
    let mut listing: Value = sqlx::query_scalar(listing!(
        concat!(
            "select q.id, q.created_at from questions q where q.course_id = $1
               and (q.retired_at is not null) = $3
               and ($4::text is null or q.kind::text = $4) and ($5::text is null or q.topic = $5)
               and ($6::int is null or q.difficulty = $6) and ",
            contains_text!("coalesce(q.prompt->>'text', '')", "$2")
        ),
        "created_at desc, id",
        concat!("(select ", bank_question!(), " from questions q where q.id = f.id)"),
        "$7",
        "$8"
    ))
    .bind(course_id)
    .bind(filter.term)
    .bind(filter.retired)
    .bind(filter.kind)
    .bind(filter.topic)
    .bind(filter.difficulty)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?;
    let topics: Vec<String> = sqlx::query_scalar("select distinct topic from questions where course_id = $1 order by 1")
        .bind(course_id)
        .fetch_all(pool)
        .await?;
    listing["topics"] = json!(topics);
    Ok(listing)
}

async fn record(db: &mut PgConnection, actor: Uuid, action: &str, id: Uuid, detail: Value) -> Result<(), StoreError> {
    audit::record(db, Some(actor), None, action, "question", &id.to_string(), detail).await
}

async fn insert(db: &mut PgConnection, actor: Uuid, course_id: Uuid, new: &Question) -> Result<Uuid, StoreError> {
    Ok(sqlx::query_scalar(
        "insert into questions (course_id, kind, topic, difficulty, prompt, options, answer_key, explanation, created_by)
         values ($1, $2::question_kind, $3, $4, $5, $6, $7, $8, $9) returning id",
    )
    .bind(course_id)
    .bind(&new.kind)
    .bind(&new.topic)
    .bind(new.difficulty)
    .bind(json!({ "text": new.text }))
    .bind(&new.options)
    .bind(&new.answer)
    .bind(&new.explanation)
    .bind(actor)
    .fetch_one(db)
    .await?)
}

pub async fn create(pool: &PgPool, actor: Uuid, course_id: Uuid, new: &Question) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    authoring::require_course(&mut tx, actor, course_id).await?;
    let id = insert(&mut tx, actor, course_id, new).await?;
    record(&mut tx, actor, "question.created", id, json!({ "courseId": course_id })).await?;
    let view = view(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}

/// Kiểm trước khi đọc tệp.
pub async fn require_manage(pool: &PgPool, actor: Uuid, course_id: Uuid) -> Result<(), StoreError> {
    authoring::require_course(&mut *pool.acquire().await?, actor, course_id).await
}

/// Nhập cả loạt: được hết hoặc không câu nào. Gửi lại cùng khóa trả kết quả cũ.
pub async fn add_many(
    pool: &PgPool,
    actor: Uuid,
    course_id: Uuid,
    new: &[Question],
    request: idempotency::Request,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    authoring::require_course(&mut tx, actor, course_id).await?;
    if let Some(done) = idempotency::replay(&mut tx, actor, request).await? {
        return Ok(done);
    }
    for question in new {
        insert(&mut tx, actor, course_id, question).await?;
    }
    let detail = json!({ "added": new.len() });
    audit::record(&mut tx, Some(actor), None, "question.imported", "course", &course_id.to_string(), detail).await?;
    let response = json!({ "added": new.len() });
    idempotency::save(&mut tx, actor, request, 201, &response).await?;
    tx.commit().await?;
    Ok(response)
}

async fn require_question(db: &mut PgConnection, actor: Uuid, id: Uuid) -> Result<(), StoreError> {
    sqlx::query_scalar::<_, Uuid>(concat!(
        "select q.id from questions q join courses c on c.id = q.course_id where q.id = $2 and ",
        manages!()
    ))
    .bind(actor)
    .bind(id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)?;
    Ok(())
}

/// Câu đã dùng: trigger trả `QuestionLocked`. Chủ đề và độ khó vẫn đổi được.
pub async fn save(
    pool: &PgPool,
    actor: Uuid,
    id: Uuid,
    row_version: i32,
    new: &Question,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_question(&mut tx, actor, id).await?;
    // Khóa các bản đang dùng câu này trước, cùng thứ tự với gửi duyệt, để trigger thấy đúng trạng thái.
    sqlx::query(
        "select v.id from course_versions v where v.id in (
             select x.version_id from exam_questions e join exams x on x.id = e.exam_id where e.question_id = $1)
         order by v.id for share",
    )
    .bind(id)
    .execute(&mut *tx)
    .await?;
    let held: i32 = sqlx::query_scalar("select row_version from questions where id = $1 for update")
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
    if held != row_version {
        return Err(StoreError::Conflict);
    }
    // Giữ nguyên phần khác của `prompt` (ví dụ hình) mà hợp đồng không sửa được.
    sqlx::query(
        "update questions set kind = $2::question_kind, topic = $3, difficulty = $4,
                prompt = prompt || jsonb_build_object('text', $5::text), options = $6, answer_key = $7,
                explanation = $8, row_version = row_version + 1
         where id = $1",
    )
    .bind(id)
    .bind(&new.kind)
    .bind(&new.topic)
    .bind(new.difficulty)
    .bind(&new.text)
    .bind(&new.options)
    .bind(&new.answer)
    .bind(&new.explanation)
    .execute(&mut *tx)
    .await?;
    record(&mut tx, actor, "question.saved", id, json!({})).await?;
    let view = view(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}

pub async fn retire(pool: &PgPool, actor: Uuid, id: Uuid, retired: bool) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_question(&mut tx, actor, id).await?;
    let changed = sqlx::query(
        "update questions set retired_at = case when $2 then now() end
         where id = $1 and (retired_at is not null) <> $2",
    )
    .bind(id)
    .bind(retired)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if changed > 0 {
        record(&mut tx, actor, "question.retired", id, json!({ "retired": retired })).await?;
    }
    let view = view(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}
