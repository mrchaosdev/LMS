//! Bắt đầu lượt thi và đọc lượt thi. Không hàm nào ở đây đưa `answer_key` ra ngoài.
use serde_json::Value;
use sqlx::PgPool;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{StoreError, grading};

pub struct Started {
    pub attempt_id: Uuid,
    /// `false` khi trả lại lượt đang mở.
    pub created: bool,
}

#[derive(sqlx::FromRow)]
pub struct AttemptHead {
    pub id: Uuid,
    pub status: String,
    pub server_now: OffsetDateTime,
    pub deadline_at: OffsetDateTime,
}

#[derive(sqlx::FromRow)]
pub struct AttemptQuestion {
    pub question_id: Uuid,
    pub position: i32,
    pub points: i32,
    pub kind: String,
    pub prompt: Value,
    pub options: Value,
    pub revision: Option<i32>,
    pub value: Option<Value>,
}

/// Trả lượt đang mở của `user_id`, hoặc tạo lượt mới và chụp câu hỏi.
pub async fn start(pool: &PgPool, user_id: Uuid, exam_id: Uuid, enrollment_id: Uuid) -> Result<Started, StoreError> {
    let mut tx = pool.begin().await?;
    // Khóa ghi danh để các lần bấm đồng thời xếp hàng. Đề phải thuộc phiên bản của lớp.
    let (max_attempts, lapsed, cancelled): (i32, bool, bool) = sqlx::query_as(
        "select x.max_attempts, coalesce(e.expires_at < now(), false), c.cancelled_at is not null from enrollments e
         join classes c on c.id = e.class_id
         join exams x on x.version_id = c.version_id
         where e.id = $2 and e.user_id = $1 and x.id = $3 and e.withdrawn_at is null
         for no key update of e",
    )
    .bind(user_id)
    .bind(enrollment_id)
    .bind(exam_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;

    if cancelled {
        return Err(StoreError::ClassCancelled);
    }

    let open: Option<(Uuid, bool)> = sqlx::query_as(
        "select id, clock_timestamp() > deadline_at + interval '5 seconds' from attempts
         where exam_id = $1 and enrollment_id = $2 and status = 'in_progress'
         for update",
    )
    .bind(exam_id)
    .bind(enrollment_id)
    .fetch_optional(&mut *tx)
    .await?;
    if let Some((attempt_id, expired)) = open {
        if !expired {
            tx.commit().await?;
            return Ok(Started { attempt_id, created: false });
        }
        grading::grade(&mut tx, attempt_id, true).await?;
    }

    if lapsed {
        // Hết hạn học: không mở lượt mới, nhưng vẫn giữ việc nộp lượt quá hạn ở trên.
        tx.commit().await?;
        return Err(StoreError::EnrollmentExpired);
    }

    let number: i32 = sqlx::query_scalar(
        "select coalesce(max(number), 0) + 1 from attempts where exam_id = $1 and enrollment_id = $2",
    )
    .bind(exam_id)
    .bind(enrollment_id)
    .fetch_one(&mut *tx)
    .await?;
    if number > max_attempts {
        // Vẫn giữ việc nộp lượt quá hạn ở trên.
        tx.commit().await?;
        return Err(StoreError::NoAttemptsLeft);
    }

    // Đề chưa có câu hỏi thì coi như chưa có đề.
    let attempt_id: Uuid = sqlx::query_scalar(
        "insert into attempts (exam_id, enrollment_id, number, deadline_at, max_score)
         select x.id, $2, $3, now() + make_interval(mins => x.duration_minutes), sum(eq.points)::int
         from exams x join exam_questions eq on eq.exam_id = x.id
         where x.id = $1
         group by x.id
         returning id",
    )
    .bind(exam_id)
    .bind(enrollment_id)
    .bind(number)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;

    sqlx::query(
        "insert into attempt_questions (attempt_id, question_id, position, points, kind, prompt, options, answer_key)
         select $1, q.id, eq.position, eq.points, q.kind, q.prompt, q.options, q.answer_key
         from exam_questions eq join questions q on q.id = eq.question_id
         where eq.exam_id = $2",
    )
    .bind(attempt_id)
    .bind(exam_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(Started { attempt_id, created: true })
}

/// Lượt thi của chính `user_id` kèm câu hỏi và đáp án đã lưu.
pub async fn view(
    pool: &PgPool,
    user_id: Uuid,
    attempt_id: Uuid,
) -> Result<(AttemptHead, Vec<AttemptQuestion>), StoreError> {
    let head: AttemptHead = sqlx::query_as(
        "select a.id, a.status::text as status, now() as server_now, a.deadline_at
         from attempts a join enrollments e on e.id = a.enrollment_id
         where a.id = $2 and e.user_id = $1",
    )
    .bind(user_id)
    .bind(attempt_id)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)?;
    let questions = sqlx::query_as(
        "select aq.question_id, aq.position, aq.points, aq.kind::text as kind, aq.prompt, aq.options,
                an.revision, an.value
         from attempt_questions aq
         join attempts a on a.id = aq.attempt_id
         join enrollments e on e.id = a.enrollment_id
         left join answers an on an.attempt_id = aq.attempt_id and an.question_id = aq.question_id
         where aq.attempt_id = $2 and e.user_id = $1
         order by aq.position",
    )
    .bind(user_id)
    .bind(attempt_id)
    .fetch_all(pool)
    .await?;
    Ok((head, questions))
}
