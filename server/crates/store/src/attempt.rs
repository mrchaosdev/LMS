//! Bắt đầu lượt thi và đọc lượt thi. Không hàm nào ở đây đưa `answer_key` ra ngoài.
use serde_json::Value;
use sqlx::{PgConnection, PgPool};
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
    // Hạn nộp do máy chủ tính, kể cả giờ thêm. `max_score` ghi đúng sau khi chụp đề.
    let attempt_id: Uuid = sqlx::query_scalar(
        "insert into attempts (exam_id, enrollment_id, number, deadline_at, max_score)
         select x.id, $2, $3, now() + make_interval(secs => x.duration_minutes * 60
                  * (100 + coalesce((select ac.extra_percent from accommodations ac where ac.enrollment_id = $2), 0))
                  / 100.0), 1
         from exams x
         where x.id = $1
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
    draw(&mut tx, attempt_id, exam_id).await?;
    // Đề không chụp được câu nào thì coi như chưa có đề.
    let sized = sqlx::query(
        "update attempts set max_score = t.total
         from (select sum(points)::int as total from attempt_questions where attempt_id = $1) t
         where id = $1 and t.total > 0",
    )
    .bind(attempt_id)
    .execute(&mut *tx)
    .await?;
    if sized.rows_affected() == 0 {
        return Err(StoreError::NotFound);
    }
    tx.commit().await?;
    Ok(Started { attempt_id, created: true })
}

/// Rút câu ngẫu nhiên theo từng dòng của đề, không trùng câu đã có. Đề đã rút cố định cho lượt này.
/// Ngân hàng thiếu (câu ngừng dùng sau khi công bố) thì rút được bao nhiêu lấy bấy nhiêu.
async fn draw(db: &mut PgConnection, attempt_id: Uuid, exam_id: Uuid) -> Result<(), StoreError> {
    let draws: Vec<(i32,)> = sqlx::query_as("select position from exam_draws where exam_id = $1 order by position")
        .bind(exam_id)
        .fetch_all(&mut *db)
        .await?;
    for (position,) in draws {
        sqlx::query(
            "insert into attempt_questions (attempt_id, question_id, position, points, kind, prompt, options, answer_key)
             select $1, p.id,
                    (select coalesce(max(position), 0) from attempt_questions where attempt_id = $1)
                      + row_number() over ()::int,
                    p.points, p.kind, p.prompt, p.options, p.answer_key
             from (select q.id, d.points, q.kind, q.prompt, q.options, q.answer_key
                   from exam_draws d
                   join exams x on x.id = d.exam_id
                   join course_versions v on v.id = x.version_id
                   join questions q on q.course_id = v.course_id and q.topic = d.topic and q.retired_at is null
                        and (d.difficulty is null or q.difficulty = d.difficulty)
                   where d.exam_id = $2 and d.position = $3
                     and not exists (select 1 from attempt_questions h where h.attempt_id = $1 and h.question_id = q.id)
                     and not exists (select 1 from exam_questions f where f.exam_id = $2 and f.question_id = q.id)
                   order by random()
                   limit (select count from exam_draws where exam_id = $2 and position = $3)) p",
        )
        .bind(attempt_id)
        .bind(exam_id)
        .bind(position)
        .execute(&mut *db)
        .await?;
    }
    Ok(())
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
