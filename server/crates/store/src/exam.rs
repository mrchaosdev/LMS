use serde_json::Value;
use sqlx::{PgConnection, PgPool};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::StoreError;

#[derive(Debug, sqlx::FromRow)]
pub struct SavedAnswer {
    pub accepted: bool,
    pub revision: i32,
    pub saved_at: OffsetDateTime,
}

/// Lớp đã hủy là `ClassCancelled`; người đã rút coi như không còn lượt thi này.
pub(crate) async fn require_writable(db: &mut PgConnection, user_id: Uuid, attempt_id: Uuid) -> Result<(), StoreError> {
    let (cancelled, withdrawn): (bool, bool) = sqlx::query_as(
        "select cl.cancelled_at is not null, e.withdrawn_at is not null from attempts a
         join enrollments e on e.id = a.enrollment_id
         join classes cl on cl.id = e.class_id
         where a.id = $2 and e.user_id = $1",
    )
    .bind(user_id)
    .bind(attempt_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)?;
    if cancelled {
        return Err(StoreError::ClassCancelled);
    }
    if withdrawn {
        return Err(StoreError::NotFound);
    }
    Ok(())
}

/// Lưu đáp án của chính `user_id`. Bản có revision cũ hơn không ghi đè.
pub async fn save_answer(
    pool: &PgPool,
    user_id: Uuid,
    attempt_id: Uuid,
    question_id: Uuid,
    revision: i32,
    value: &[String],
) -> Result<SavedAnswer, StoreError> {
    require_writable(&mut *pool.acquire().await?, user_id, attempt_id).await?;
    let written = sqlx::query_as::<_, SavedAnswer>(
        "insert into answers (attempt_id, question_id, revision, value)
         select aq.attempt_id, aq.question_id, $4, $5
         from attempt_questions aq
         join attempts a on a.id = aq.attempt_id
         join enrollments e on e.id = a.enrollment_id
         where aq.attempt_id = $2 and aq.question_id = $3 and e.user_id = $1
         on conflict (attempt_id, question_id) do update
           set revision = excluded.revision, value = excluded.value, saved_at = now()
           where excluded.revision > answers.revision
         returning true as accepted, revision, saved_at",
    )
    .bind(user_id)
    .bind(attempt_id)
    .bind(question_id)
    .bind(revision)
    .bind(Value::from(value))
    .fetch_optional(pool)
    .await?;
    if let Some(row) = written {
        return Ok(row);
    }
    // Không ghi: hoặc bản gửi lên đã cũ, hoặc không có quyền.
    sqlx::query_as(
        "select false as accepted, an.revision, an.saved_at
         from answers an
         join attempts a on a.id = an.attempt_id
         join enrollments e on e.id = a.enrollment_id
         where an.attempt_id = $2 and an.question_id = $3 and e.user_id = $1",
    )
    .bind(user_id)
    .bind(attempt_id)
    .bind(question_id)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)
}
