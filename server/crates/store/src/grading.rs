//! Nộp và chấm. Mỗi lượt được khóa rồi chấm trọn trong một transaction.
use lms_domain::exam::grade_objective;
use sqlx::{PgConnection, PgPool, types::Json};
use serde_json::Value;
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{StoreError, evidence};

/// `Result.topics` của lượt `a`: chủ đề yếu nhất trước.
macro_rules! topics {
    () => {
        "(select coalesce(jsonb_agg(jsonb_build_object('topic', t.topic, 'points', t.points, 'maxPoints', t.max_points)
                  order by t.points::numeric / t.max_points, t.topic), '[]'::jsonb)
           from (select q.topic, sum(coalesce(an.points, 0)) as points, sum(aq.points) as max_points
                 from attempt_questions aq join questions q on q.id = aq.question_id
                 left join answers an on an.attempt_id = aq.attempt_id and an.question_id = aq.question_id
                 where aq.attempt_id = a.id group by q.topic) t)"
    };
}

/// `Result.canAppeal` của lượt `a`.
macro_rules! can_appeal {
    () => {
        "(a.status = 'graded' and coalesce(a.graded_at, a.submitted_at) > now() - interval '7 days'
           and not exists (select 1 from learner_requests lr where lr.attempt_id = a.id and lr.state <> 'cancelled'))"
    };
}
pub(crate) use {can_appeal, topics};

#[derive(sqlx::FromRow)]
pub struct Outcome {
    pub attempt_id: Uuid,
    pub status: String,
    pub submitted_at: OffsetDateTime,
    pub score: Option<i32>,
    pub max_score: i32,
    pub pass_percent: i32,
    pub topics: Value,
    pub can_appeal: bool,
}

#[derive(sqlx::FromRow)]
struct Graded {
    question_id: Uuid,
    written: bool,
    points: i32,
    answer_key: Option<Json<Vec<String>>>,
    value: Option<Json<Vec<String>>>,
}

/// Nộp lượt thi của `user_id`. Đã nộp rồi thì trả kết quả cũ.
pub async fn submit(pool: &PgPool, user_id: Uuid, attempt_id: Uuid) -> Result<Outcome, StoreError> {
    let mut tx = pool.begin().await?;
    // Khóa ghi danh trước lượt thi: chấm xong sẽ ghi bằng chứng.
    sqlx::query_scalar::<_, Uuid>(
        "select e.id from attempts a join enrollments e on e.id = a.enrollment_id
         where a.id = $2 and e.user_id = $1
         for no key update of e",
    )
    .bind(user_id)
    .bind(attempt_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    let open: bool = sqlx::query_scalar(
        "select a.status = 'in_progress' from attempts a
         join enrollments e on e.id = a.enrollment_id
         where a.id = $2 and e.user_id = $1
         for update of a",
    )
    .bind(user_id)
    .bind(attempt_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    if open {
        crate::exam::require_writable(&mut tx, user_id, attempt_id).await?;
        grade(&mut tx, attempt_id, false).await?;
    }
    // Điểm do người chấm chỉ hiện cho học viên sau khi công bố.
    let outcome = sqlx::query_as(concat!(
        "select a.id as attempt_id, a.status::text as status, a.submitted_at, a.max_score, x.pass_percent,
                case when a.graded_by is null or exists (select 1 from decisions d where d.enrollment_id = e.id)
                     then a.score end as score,
                case when a.status = 'graded' and (a.graded_by is null
                          or exists (select 1 from decisions d where d.enrollment_id = e.id))
                     then ",
        topics!(),
        " else '[]'::jsonb end as topics, ",
        can_appeal!(),
        " as can_appeal
         from attempts a
         join exams x on x.id = a.exam_id
         join enrollments e on e.id = a.enrollment_id
         where a.id = $2 and e.user_id = $1"
    ))
    .bind(user_id)
    .bind(attempt_id)
    .fetch_one(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(outcome)
}

/// Các lượt còn mở đã quá hạn hơn 5 giây, cũ nhất trước.
pub async fn expired(pool: &PgPool, limit: i64) -> Result<Vec<Uuid>, StoreError> {
    Ok(sqlx::query_scalar(
        "select id from attempts
         where status = 'in_progress' and deadline_at < now() - interval '5 seconds'
         order by deadline_at limit $1",
    )
    .bind(limit)
    .fetch_all(pool)
    .await?)
}

/// Tác vụ nền nộp một lượt quá hạn. Trả `false` nếu nơi khác đang giữ hoặc đã nộp.
pub async fn auto_submit(pool: &PgPool, attempt_id: Uuid) -> Result<bool, StoreError> {
    let mut tx = pool.begin().await?;
    let enrollment: Option<Uuid> = sqlx::query_scalar(
        "select e.id from attempts a join enrollments e on e.id = a.enrollment_id
         where a.id = $1
         for no key update of e skip locked",
    )
    .bind(attempt_id)
    .fetch_optional(&mut *tx)
    .await?;
    if enrollment.is_none() {
        return Ok(false);
    }
    let claimed: Option<Uuid> = sqlx::query_scalar(
        "select id from attempts
         where id = $1 and status = 'in_progress' and deadline_at < now() - interval '5 seconds'
         for update skip locked",
    )
    .bind(attempt_id)
    .fetch_optional(&mut *tx)
    .await?;
    if claimed.is_none() {
        return Ok(false);
    }
    grade(&mut tx, attempt_id, true).await?;
    tx.commit().await?;
    Ok(true)
}

/// Người gọi phải đang giữ khóa trên ghi danh, rồi khóa `for update` trên lượt thi còn mở.
pub(crate) async fn grade(conn: &mut PgConnection, attempt_id: Uuid, auto: bool) -> Result<(), StoreError> {
    let rows: Vec<Graded> = sqlx::query_as(
        "select aq.question_id, aq.kind = 'written' as written, aq.points, aq.answer_key, an.value
         from attempt_questions aq
         left join answers an on an.attempt_id = aq.attempt_id and an.question_id = aq.question_id
         where aq.attempt_id = $1",
    )
    .bind(attempt_id)
    .fetch_all(&mut *conn)
    .await?;

    let mut ids = Vec::with_capacity(rows.len());
    let mut points = Vec::with_capacity(rows.len());
    let mut total = 0;
    let mut pending = false;
    for row in rows {
        if row.written {
            pending = true;
            continue;
        }
        let (Some(value), Some(key)) = (row.value, row.answer_key) else { continue };
        let got = grade_objective(&value.0, &key.0, row.points);
        total += got;
        ids.push(row.question_id);
        points.push(got);
    }

    sqlx::query(
        "update answers an set points = g.points
         from unnest($2::uuid[], $3::int4[]) as g(question_id, points)
         where an.attempt_id = $1 and an.question_id = g.question_id",
    )
    .bind(attempt_id)
    .bind(ids)
    .bind(points)
    .execute(&mut *conn)
    .await?;

    let (status, score) = if pending { ("submitted", None) } else { ("graded", Some(total)) };
    sqlx::query(
        "update attempts set status = $2::attempt_status, score = $3, submitted_at = now(), auto_submitted = $4
         where id = $1",
    )
    .bind(attempt_id)
    .bind(status)
    .bind(score)
    .bind(auto)
    .execute(&mut *conn)
    .await?;
    if !pending {
        evidence::from_exam(conn, attempt_id, false).await?;
    }
    Ok(())
}
