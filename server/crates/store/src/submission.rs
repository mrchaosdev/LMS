//! Bài nộp phía học viên. Mọi câu lọc theo chủ ghi danh. Đã nộp thì khóa.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, audit, peer};

const MAX_FILES: i64 = 20;
/// Tổng dung lượng một lần nộp, để một học viên không làm đầy đĩa.
const MAX_TOTAL: i64 = 1024 * 1024 * 1024;

/// Tệp của lần nộp `s`, còn `prefix` để `api` ký liên kết.
macro_rules! files_json {
    () => {
        "(select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'fileName', f.file_name, 'mime', f.mime,
             'bytes', f.bytes, 'prefix', f.storage_prefix) order by f.created_at, f.id), '[]'::jsonb)
           from submission_files f where f.submission_id = s.id)"
    };
}

/// `Submission` của dòng `s`. Điểm và lời phê chỉ có sau khi chấm; nhận xét bạn học không kèm tên.
macro_rules! submission_json {
    () => {
        concat!(
            "jsonb_build_object('id', s.id, 'number', s.number, 'state', s.state, 'rowVersion', s.row_version,
               'body', s.body, 'files', ",
            files_json!(),
            ", 'submittedAt', ",
            utc!("s.submitted_at"),
            ", 'late', s.late,
               'scores', case when s.state in ('graded', 'returned') then s.scores end,
               'points', s.points, 'maxPoints', s.max_points, 'passed', s.passed,
               'feedback', case when s.state in ('graded', 'returned') then s.feedback else '' end,
               'gradedAt', ",
            utc!("s.graded_at"),
            ", 'peerComments', case when s.state in ('graded', 'returned') then
                 (select coalesce(jsonb_agg(jsonb_build_object('scores', m.scores, 'comment', m.comment)
                    order by m.done_at, m.marker_id), '[]'::jsonb)
                  from submission_marks m where m.submission_id = s.id and m.kind = 'peer' and m.done_at is not null)
                 else '[]'::jsonb end,
               'canAppeal', s.state = 'graded' and s.graded_at > now() - interval '7 days'
                 and not exists (select 1 from learner_requests r where r.submission_id = s.id and r.state <> 'cancelled'))"
        )
    };
}

/// Người gọi đã kiểm quyền trên `submission_id`.
pub(crate) async fn json_of(db: &mut PgConnection, submission_id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!("select ", submission_json!(), " from submissions s where s.id = $1"))
        .bind(submission_id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)
}

/// Khóa ghi danh của chính người gọi trước khi ghi; hết hạn hoặc lớp đã hủy thì từ chối.
async fn lock_own(db: &mut PgConnection, user_id: Uuid, enrollment_id: Uuid) -> Result<(), StoreError> {
    let (lapsed, cancelled): (bool, bool) = sqlx::query_as(
        "select coalesce(e.expires_at < now(), false), c.cancelled_at is not null
         from enrollments e join classes c on c.id = e.class_id
         where e.id = $2 and e.user_id = $1 and e.withdrawn_at is null
         for no key update of e",
    )
    .bind(user_id)
    .bind(enrollment_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)?;
    if cancelled {
        return Err(StoreError::ClassCancelled);
    }
    if lapsed {
        return Err(StoreError::EnrollmentExpired);
    }
    Ok(())
}

async fn enrollment_of(db: &mut PgConnection, user_id: Uuid, submission_id: Uuid) -> Result<Uuid, StoreError> {
    sqlx::query_scalar(
        "select e.id from submissions s join enrollments e on e.id = s.enrollment_id
         where s.id = $2 and e.user_id = $1 and e.withdrawn_at is null",
    )
    .bind(user_id)
    .bind(submission_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

/// Khóa ghi danh rồi lần nộp; trả (ghi danh, còn là nháp).
async fn lock_submission(db: &mut PgConnection, user_id: Uuid, submission_id: Uuid) -> Result<(Uuid, bool), StoreError> {
    let enrollment = enrollment_of(db, user_id, submission_id).await?;
    lock_own(db, user_id, enrollment).await?;
    let draft: bool = sqlx::query_scalar("select state = 'draft' from submissions where id = $1 and enrollment_id = $2 for update")
        .bind(submission_id)
        .bind(enrollment)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)?;
    Ok((enrollment, draft))
}

/// `MyAssignment`.
pub async fn mine(pool: &PgPool, user_id: Uuid, enrollment_id: Uuid, assignment_id: Uuid) -> Result<Value, StoreError> {
    let mut db = pool.acquire().await?;
    sqlx::query_scalar(concat!(
        "select jsonb_build_object('id', t.id, 'title', t.title, 'instructions', t.instructions,
           'template', (select jsonb_build_object('fileName', a.file_name, 'mime', a.mime, 'bytes', a.bytes,
                          'prefix', a.storage_prefix) from assets a where a.id = t.template_id),
           'rubric', t.rubric, 'passPercent', t.pass_percent, 'dueAt', ",
        utc!("(e.created_at + make_interval(days => t.due_days))"),
        ", 'submissionsLeft', greatest(t.max_submissions - n.sent, 0),
           'canStart', not n.busy and not n.passed and n.sent < t.max_submissions
              and coalesce(e.expires_at >= now(), true) and c.cancelled_at is null,
           'peerReviews', t.peer_reviews,
           'submissions', (select coalesce(jsonb_agg(",
        submission_json!(),
        " order by s.number desc), '[]'::jsonb) from submissions s
              where s.assignment_id = t.id and s.enrollment_id = e.id))
         from enrollments e
         join classes c on c.id = e.class_id
         join assignments t on t.version_id = c.version_id
         cross join lateral (
           select count(*) filter (where s.state <> 'draft') as sent,
                  coalesce(bool_or(s.state in ('draft', 'submitted')), false) as busy,
                  coalesce(bool_or(s.passed), false) as passed
           from submissions s where s.assignment_id = t.id and s.enrollment_id = e.id) n
         where e.id = $2 and e.user_id = $1 and t.id = $3 and e.withdrawn_at is null"
    ))
    .bind(user_id)
    .bind(enrollment_id)
    .bind(assignment_id)
    .fetch_optional(&mut *db)
    .await?
    .ok_or(StoreError::NotFound)
}

/// Bản nháp đang mở, hoặc bản mới. `true` khi vừa tạo.
pub async fn start(
    pool: &PgPool,
    user_id: Uuid,
    enrollment_id: Uuid,
    assignment_id: Uuid,
) -> Result<(Value, bool), StoreError> {
    let mut tx = pool.begin().await?;
    lock_own(&mut tx, user_id, enrollment_id).await?;
    let (max_submissions, max_points): (i32, i32) = sqlx::query_as(
        "select t.max_submissions,
                coalesce((select sum((r->>'maxPoints')::int) from jsonb_array_elements(t.rubric) r), 0)::int
         from enrollments e join classes c on c.id = e.class_id join assignments t on t.version_id = c.version_id
         where e.id = $1 and t.id = $2",
    )
    .bind(enrollment_id)
    .bind(assignment_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    let (draft, waiting, passed, count): (Option<Uuid>, bool, bool, i32) = sqlx::query_as(
        "select (array_agg(id) filter (where state = 'draft'))[1], coalesce(bool_or(state = 'submitted'), false),
                coalesce(bool_or(passed), false), coalesce(max(number), 0)
         from submissions where enrollment_id = $1 and assignment_id = $2",
    )
    .bind(enrollment_id)
    .bind(assignment_id)
    .fetch_one(&mut *tx)
    .await?;
    if let Some(id) = draft {
        let found = json_of(&mut tx, id).await?;
        return Ok((found, false));
    }
    // Đề không có thang điểm thì chưa nộp được.
    if waiting || passed || count >= max_submissions || max_points == 0 {
        return Err(StoreError::SubmissionClosed);
    }
    let id: Uuid = sqlx::query_scalar(
        "insert into submissions (assignment_id, enrollment_id, number, max_points) values ($1, $2, $3, $4) returning id",
    )
    .bind(assignment_id)
    .bind(enrollment_id)
    .bind(count + 1)
    .bind(max_points)
    .fetch_one(&mut *tx)
    .await?;
    record(&mut tx, user_id, "submission.started", id).await?;
    let found = json_of(&mut tx, id).await?;
    tx.commit().await?;
    Ok((found, true))
}

async fn record(db: &mut PgConnection, user_id: Uuid, action: &str, id: Uuid) -> Result<(), StoreError> {
    audit::record(db, Some(user_id), None, action, "submission", &id.to_string(), json!({})).await
}

pub async fn save(
    pool: &PgPool,
    user_id: Uuid,
    submission_id: Uuid,
    row_version: i32,
    body: &str,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (_, draft) = lock_submission(&mut tx, user_id, submission_id).await?;
    if !draft {
        return Err(StoreError::SubmissionClosed);
    }
    let updated = sqlx::query("update submissions set body = $3, row_version = row_version + 1 where id = $1 and row_version = $2")
        .bind(submission_id)
        .bind(row_version)
        .bind(body)
        .execute(&mut *tx)
        .await?;
    if updated.rows_affected() == 0 {
        return Err(StoreError::Conflict);
    }
    record(&mut tx, user_id, "submission.saved", submission_id).await?;
    let found = json_of(&mut tx, submission_id).await?;
    tx.commit().await?;
    Ok(found)
}

/// Kiểm trước khi nhận thân tệp.
pub async fn require_draft(pool: &PgPool, user_id: Uuid, submission_id: Uuid) -> Result<(), StoreError> {
    let draft: bool = sqlx::query_scalar(
        "select s.state = 'draft' from submissions s join enrollments e on e.id = s.enrollment_id
         where s.id = $2 and e.user_id = $1 and e.withdrawn_at is null",
    )
    .bind(user_id)
    .bind(submission_id)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)?;
    if draft { Ok(()) } else { Err(StoreError::SubmissionClosed) }
}

pub struct NewFile {
    pub file_name: String,
    pub mime: &'static str,
    pub bytes: i64,
    pub prefix: String,
}

/// `SubmissionFile`, còn `prefix`.
pub async fn add_file(pool: &PgPool, user_id: Uuid, submission_id: Uuid, new: &NewFile) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (_, draft) = lock_submission(&mut tx, user_id, submission_id).await?;
    if !draft {
        return Err(StoreError::SubmissionClosed);
    }
    let (count, total): (i64, i64) =
        sqlx::query_as("select count(*), coalesce(sum(bytes), 0)::int8 from submission_files where submission_id = $1")
            .bind(submission_id)
            .fetch_one(&mut *tx)
            .await?;
    if count >= MAX_FILES {
        return Err(StoreError::Invalid { field: "name", message: "Tối đa 20 tệp một lần nộp." });
    }
    if total + new.bytes > MAX_TOTAL {
        return Err(StoreError::Invalid { field: "name", message: "Tổng các tệp một lần nộp tối đa 1 GB." });
    }
    let file: Value = sqlx::query_scalar(
        "insert into submission_files (submission_id, file_name, mime, bytes, storage_prefix)
         values ($1, $2, $3, $4, $5)
         returning jsonb_build_object('id', id, 'fileName', file_name, 'mime', mime, 'bytes', bytes,
                                      'prefix', storage_prefix)",
    )
    .bind(submission_id)
    .bind(&new.file_name)
    .bind(new.mime)
    .bind(new.bytes)
    .bind(&new.prefix)
    .fetch_one(&mut *tx)
    .await?;
    record(&mut tx, user_id, "submission.file_added", submission_id).await?;
    tx.commit().await?;
    Ok(file)
}

/// Trả tiền tố để xóa khỏi kho.
pub async fn remove_file(pool: &PgPool, user_id: Uuid, file_id: Uuid) -> Result<String, StoreError> {
    let mut tx = pool.begin().await?;
    let submission: Uuid = sqlx::query_scalar(
        "select s.id from submission_files f join submissions s on s.id = f.submission_id
         join enrollments e on e.id = s.enrollment_id
         where f.id = $2 and e.user_id = $1 and e.withdrawn_at is null",
    )
    .bind(user_id)
    .bind(file_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    let (_, draft) = lock_submission(&mut tx, user_id, submission).await?;
    if !draft {
        return Err(StoreError::SubmissionClosed);
    }
    let prefix: String = sqlx::query_scalar("delete from submission_files where id = $1 returning storage_prefix")
        .bind(file_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(StoreError::NotFound)?;
    record(&mut tx, user_id, "submission.file_removed", submission).await?;
    tx.commit().await?;
    Ok(prefix)
}

/// Nộp. Đã nộp rồi thì trả lần đó như đang có.
pub async fn submit(pool: &PgPool, user_id: Uuid, submission_id: Uuid) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let enrollment = enrollment_of(&mut tx, user_id, submission_id).await?;
    let sent: bool = sqlx::query_scalar("select state <> 'draft' from submissions where id = $1")
        .bind(submission_id)
        .fetch_one(&mut *tx)
        .await?;
    if sent {
        return json_of(&mut tx, submission_id).await;
    }
    lock_own(&mut tx, user_id, enrollment).await?;
    let (draft, empty, assignment): (bool, bool, Uuid) = sqlx::query_as(
        "select s.state = 'draft',
                btrim(s.body) = '' and not exists (select 1 from submission_files f where f.submission_id = s.id),
                s.assignment_id
         from submissions s where s.id = $1 for update",
    )
    .bind(submission_id)
    .fetch_one(&mut *tx)
    .await?;
    if draft {
        if empty {
            return Err(StoreError::Invalid { field: "body", message: "Cần viết bài hoặc đính tệp." });
        }
        sqlx::query(
            "update submissions s set state = 'submitted', submitted_at = now(), row_version = s.row_version + 1,
                    late = coalesce(now() > e.created_at + make_interval(days => t.due_days), false)
             from enrollments e, assignments t
             where s.id = $1 and e.id = s.enrollment_id and t.id = s.assignment_id",
        )
        .bind(submission_id)
        .execute(&mut *tx)
        .await?;
        peer::assign(&mut tx, enrollment, assignment).await?;
        record(&mut tx, user_id, "submission.submitted", submission_id).await?;
    }
    let found = json_of(&mut tx, submission_id).await?;
    tx.commit().await?;
    Ok(found)
}
