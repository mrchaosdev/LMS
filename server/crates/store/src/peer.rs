//! Nhận xét chéo. Người nhận xét không bao giờ thấy tên người nộp, kể cả qua tên tệp.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, audit};

/// Giao cho đủ người nhận xét, chọn trong những người đã nộp cùng bài của lớp, ít việc nhất trước. Chạy sau
/// mỗi lần nộp nên người nộp sớm cũng được nhận xét khi có người nộp sau.
pub(crate) async fn assign(db: &mut PgConnection, enrollment_id: Uuid, assignment_id: Uuid) -> Result<(), StoreError> {
    let (class_id, wanted): (Uuid, i32) = sqlx::query_as(
        "select e.class_id, t.peer_reviews from enrollments e, assignments t where e.id = $1 and t.id = $2",
    )
    .bind(enrollment_id)
    .bind(assignment_id)
    .fetch_one(&mut *db)
    .await?;
    if wanted == 0 {
        return Ok(());
    }
    // Hai người cùng nộp xếp hàng ở đây.
    sqlx::query("select pg_advisory_xact_lock(hashtextextended($1::text || $2::text, 1))")
        .bind(class_id)
        .bind(assignment_id)
        .execute(&mut *db)
        .await?;
    let short: Vec<(Uuid, i64)> = sqlx::query_as(
        "select s.id, $3::int8 - (select count(*) from submission_marks m where m.submission_id = s.id and m.kind = 'peer')
         from submissions s join enrollments e on e.id = s.enrollment_id
         where e.class_id = $1 and s.assignment_id = $2 and s.state = 'submitted' and e.withdrawn_at is null
         order by s.submitted_at, s.id",
    )
    .bind(class_id)
    .bind(assignment_id)
    .bind(i64::from(wanted))
    .fetch_all(&mut *db)
    .await?;
    for (submission, missing) in short.into_iter().filter(|(_, missing)| *missing > 0) {
        sqlx::query(
            "insert into submission_marks (submission_id, marker_id, kind)
             select $1, p.user_id, 'peer'
             from (select distinct e.user_id from submissions o join enrollments e on e.id = o.enrollment_id
                   where e.class_id = $2 and o.assignment_id = $3 and o.state <> 'draft' and e.withdrawn_at is null) p
             where p.user_id <> (select e.user_id from submissions s join enrollments e on e.id = s.enrollment_id
                                 where s.id = $1)
               and not exists (select 1 from submission_marks m where m.submission_id = $1 and m.marker_id = p.user_id)
             order by (select count(*) from submission_marks m join submissions s on s.id = m.submission_id
                       where m.marker_id = p.user_id and m.kind = 'peer' and s.assignment_id = $3), p.user_id
             limit $4",
        )
        .bind(submission)
        .bind(class_id)
        .bind(assignment_id)
        .bind(missing)
        .execute(&mut *db)
        .await?;
    }
    Ok(())
}

/// Phần được giao của `$1`: dòng `m`, người nhận xét còn học trong lớp của bài đó.
macro_rules! my_marks {
    () => {
        "submission_marks m
         join submissions s on s.id = m.submission_id
         join enrollments e on e.id = s.enrollment_id
         join classes c on c.id = e.class_id
         join enrollments mine on mine.class_id = e.class_id and mine.user_id = m.marker_id and mine.withdrawn_at is null
         join assignments t on t.id = s.assignment_id
         where m.marker_id = $1 and m.kind = 'peer' and e.user_id <> $1 and c.cancelled_at is null
           and (s.state in ('submitted', 'graded') or m.done_at is not null)"
    };
}

/// Chưa làm xong đứng trước.
pub async fn list(pool: &PgPool, user_id: Uuid, page: Paging) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select s.id, m.assigned_at, m.done_at is not null as done, t.title, c.title as class_title from ",
            my_marks!()
        ),
        "done, assigned_at, id",
        concat!(
            "jsonb_build_object('submissionId', f.id, 'assignmentTitle', f.title, 'classTitle', f.class_title,
               'assignedAt', ",
            utc!("f.assigned_at"),
            ", 'done', f.done)"
        ),
        "$2",
        "$3"
    ))
    .bind(user_id)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// `PeerReview`. Tên tệp do máy chủ đặt; `prefix` để `api` ký liên kết ẩn tên.
async fn view(db: &mut PgConnection, user_id: Uuid, submission_id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!(
        "select jsonb_build_object('submissionId', s.id, 'assignmentTitle', t.title, 'instructions', t.instructions,
           'rubric', t.rubric, 'body', s.body, 'scores', m.scores, 'comment', m.comment, 'done', m.done_at is not null,
           'files', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id,
                        'fileName', 'tep-' || f.position || coalesce('.' || f.extension, ''), 'mime', f.mime,
                        'bytes', f.bytes, 'prefix', f.storage_prefix) order by f.position), '[]'::jsonb)
                     from (select sf.*, row_number() over (order by sf.created_at, sf.id) as position,
                                  lower(substring(sf.file_name from '\\.([A-Za-z0-9]{1,5})$')) as extension
                           from submission_files sf where sf.submission_id = s.id) f))
         from ",
        my_marks!(),
        " and s.id = $2"
    ))
    .bind(user_id)
    .bind(submission_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

pub async fn get(pool: &PgPool, user_id: Uuid, submission_id: Uuid) -> Result<Value, StoreError> {
    view(&mut *pool.acquire().await?, user_id, submission_id).await
}

/// Lưu nhận xét; `done` là gửi, gửi rồi không sửa. Không đụng điểm của bài.
pub async fn save(
    pool: &PgPool,
    user_id: Uuid,
    submission_id: Uuid,
    scores: &Value,
    comment: &str,
    done: bool,
) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let (rubric, sent): (Value, bool) = sqlx::query_as(concat!(
        "select t.rubric, m.done_at is not null from ",
        my_marks!(),
        " and s.id = $2 for update of m"
    ))
    .bind(user_id)
    .bind(submission_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    if sent {
        return Err(StoreError::Conflict);
    }
    crate::review_work::check_scores(&rubric, scores, done)?;
    if done && comment.trim().is_empty() {
        return Err(StoreError::Invalid { field: "comment", message: "Cần viết nhận xét trước khi gửi." });
    }
    sqlx::query(
        "update submission_marks set scores = $3, comment = $4, done_at = case when $5 then now() end
         where submission_id = $1 and marker_id = $2",
    )
    .bind(submission_id)
    .bind(user_id)
    .bind(scores)
    .bind(comment)
    .bind(done)
    .execute(&mut *tx)
    .await?;
    let action = if done { "peer_review.sent" } else { "peer_review.saved" };
    audit::record(&mut tx, Some(user_id), None, action, "submission", &submission_id.to_string(), json!({})).await?;
    tx.commit().await?;
    Ok(())
}
