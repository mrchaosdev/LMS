//! Chấm tự luận. Chỉ giảng viên của lớp, không chấm bài của chính mình, không lộ tên học viên.
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    Paging, StoreError, audit, evidence,
    grading::{Outcome, can_appeal, topics},
    staff::{self, Role},
};

/// Bài chờ chấm, nộp sớm nhất trước.
pub async fn queue(pool: &PgPool, actor: Uuid, class_id: Uuid, page: Paging) -> Result<Value, StoreError> {
    staff::require(&mut *pool.acquire().await?, actor, class_id, Role::Instructor).await?;
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select a.id, a.submitted_at, x.title
             from attempts a
             join enrollments e on e.id = a.enrollment_id
             join exams x on x.id = a.exam_id
             where e.class_id = $2 and e.user_id <> $1 and e.withdrawn_at is null and a.status = 'submitted' and ",
            is_staff!("e.class_id", "and s.role = 'instructor'")
        ),
        "submitted_at, id",
        concat!("jsonb_build_object('attemptId', f.id, 'examTitle', f.title, 'submittedAt', ", utc!("f.submitted_at"), ")"),
        "$3",
        "$4"
    ))
    .bind(actor)
    .bind(class_id)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

#[derive(sqlx::FromRow)]
pub struct Essay {
    pub question_id: Uuid,
    pub position: i32,
    pub prompt: Value,
    pub max_points: i32,
    pub answer: Option<String>,
}

/// Các câu tự luận của một bài chờ chấm. Đã chấm thì `Conflict`.
pub async fn essays(pool: &PgPool, actor: Uuid, attempt_id: Uuid) -> Result<Vec<Essay>, StoreError> {
    let status: String = sqlx::query_scalar(concat!(
        "select a.status::text from attempts a join enrollments e on e.id = a.enrollment_id
         where a.id = $2 and e.user_id <> $1 and a.status <> 'in_progress' and ",
        is_staff!("e.class_id", "and s.role = 'instructor'")
    ))
    .bind(actor)
    .bind(attempt_id)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)?;
    if status != "submitted" {
        return Err(StoreError::Conflict);
    }
    Ok(sqlx::query_as(
        "select aq.question_id, aq.position, aq.prompt, aq.points as max_points, an.value->>0 as answer
         from attempt_questions aq
         left join answers an on an.attempt_id = aq.attempt_id and an.question_id = aq.question_id
         where aq.attempt_id = $1 and aq.kind = 'written'
         order by aq.position",
    )
    .bind(attempt_id)
    .fetch_all(pool)
    .await?)
}

/// Chấm hết câu tự luận rồi chốt điểm. `grades` là (câu hỏi, điểm).
pub async fn grade(pool: &PgPool, actor: Uuid, attempt_id: Uuid, grades: &[(Uuid, i32)]) -> Result<Outcome, StoreError> {
    let mut tx = pool.begin().await?;
    let enrollment: Uuid = sqlx::query_scalar("select enrollment_id from attempts where id = $1")
        .bind(attempt_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(StoreError::NotFound)?;
    staff::lock_enrollment(&mut tx, actor, enrollment, Role::Instructor).await?;
    let status: String = sqlx::query_scalar("select status::text from attempts where id = $1 for update")
        .bind(attempt_id)
        .fetch_one(&mut *tx)
        .await?;
    match status.as_str() {
        "submitted" => {}
        "graded" => return Err(StoreError::Conflict),
        _ => return Err(StoreError::NotFound),
    }
    // (câu hỏi, điểm tối đa, có viết)
    let written: Vec<(Uuid, i32, bool)> = sqlx::query_as(
        "select aq.question_id, aq.points, an.question_id is not null
         from attempt_questions aq
         left join answers an on an.attempt_id = aq.attempt_id and an.question_id = aq.question_id
         where aq.attempt_id = $1 and aq.kind = 'written'",
    )
    .bind(attempt_id)
    .fetch_all(&mut *tx)
    .await?;
    let invalid = |message| StoreError::Invalid { field: "grades", message };
    if grades.len() != written.len() {
        return Err(invalid("Phải chấm đủ mọi câu tự luận, mỗi câu một lần."));
    }
    for (question, max, answered) in &written {
        let (_, points) = grades
            .iter()
            .find(|(id, _)| id == question)
            .ok_or_else(|| invalid("Phải chấm đủ mọi câu tự luận, mỗi câu một lần."))?;
        if !(0..=*max).contains(points) {
            return Err(invalid("Điểm phải từ 0 tới điểm tối đa."));
        }
        // Câu bỏ trống không có dòng đáp án để giữ điểm.
        if !answered && *points != 0 {
            return Err(invalid("Câu bỏ trống chỉ được 0 điểm."));
        }
    }
    let (ids, points): (Vec<Uuid>, Vec<i32>) = grades.iter().copied().unzip();
    sqlx::query(
        "update answers an set points = g.points
         from unnest($2::uuid[], $3::int4[]) as g(question_id, points)
         where an.attempt_id = $1 and an.question_id = g.question_id",
    )
    .bind(attempt_id)
    .bind(ids)
    .bind(points)
    .execute(&mut *tx)
    .await?;
    let outcome: Outcome = sqlx::query_as(concat!(
        "update attempts a set status = 'graded', graded_by = $2, graded_at = now(),
                score = (select coalesce(sum(points), 0)::int from answers where attempt_id = a.id)
         from exams x
         where a.id = $1 and x.id = a.exam_id
         returning a.id as attempt_id, a.status::text as status, a.submitted_at, a.score, a.max_score, x.pass_percent, ",
        topics!(),
        " as topics, ",
        can_appeal!(),
        " as can_appeal"
    ))
    .bind(attempt_id)
    .bind(actor)
    .fetch_one(&mut *tx)
    .await?;
    evidence::from_exam(&mut tx, attempt_id, false).await?;
    let detail = json!({ "score": outcome.score, "maxScore": outcome.max_score });
    audit::record(&mut tx, Some(actor), None, "attempt.graded", "attempt", &attempt_id.to_string(), detail).await?;
    tx.commit().await?;
    Ok(outcome)
}
