//! Chấm bài nộp. Giảng viên chấm, điều phối viên xem; không ai thấy bài của chính mình ở đây.
use serde_json::{Map, Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{
    Paging, StoreError, audit, evidence, jobs, submission,
    staff::{self, Role},
};

/// Điểm theo đúng mã tiêu chí, trong khoảng cho phép; `full` đòi đủ mọi tiêu chí. Trả tổng.
pub(crate) fn check_scores(rubric: &Value, scores: &Value, full: bool) -> Result<i32, StoreError> {
    let fail = |message| StoreError::Invalid { field: "scores", message };
    let empty = Map::new();
    let given = scores.as_object().unwrap_or(&empty);
    let items: Vec<(&str, i64)> = rubric
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|r| Some((r["id"].as_str()?, r["maxPoints"].as_i64()?)))
        .collect();
    let mut total = 0;
    for (id, value) in given {
        let max = items.iter().find(|(item, _)| item == id).ok_or_else(|| fail("Có tiêu chí không thuộc thang điểm."))?.1;
        let points = value.as_i64().filter(|p| (0..=max).contains(p)).ok_or_else(|| fail("Điểm ngoài khoảng cho phép."))?;
        total += points;
    }
    if full && given.len() != items.len() {
        return Err(fail("Cần chấm đủ mọi tiêu chí."));
    }
    i32::try_from(total).map_err(|_| fail("Điểm ngoài khoảng cho phép."))
}

/// Hàng chờ của lớp, đợi lâu nhất trước.
pub async fn list(
    pool: &PgPool,
    actor: Uuid,
    class_id: Uuid,
    term: &str,
    state: Option<&str>,
    assignment_id: Option<Uuid>,
    page: Paging,
) -> Result<Value, StoreError> {
    staff::require(&mut *pool.acquire().await?, actor, class_id, Role::Any).await?;
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select s.id, t.title, u.full_name, s.number, s.state, s.submitted_at, s.late, s.points, s.max_points, s.passed
             from submissions s
             join enrollments e on e.id = s.enrollment_id
             join users u on u.id = e.user_id
             join assignments t on t.id = s.assignment_id
             where e.class_id = $2 and e.user_id <> $1 and e.withdrawn_at is null and s.state <> 'draft'
               and ($4::text is null or s.state::text = $4) and ($5::uuid is null or s.assignment_id = $5) and ",
            is_staff!("e.class_id", ""),
            " and ",
            contains_text!("u.full_name", "$3")
        ),
        "submitted_at, id",
        concat!(
            "jsonb_build_object('id', f.id, 'assignmentTitle', f.title, 'fullName', f.full_name, 'number', f.number,
               'state', f.state, 'submittedAt', ",
            utc!("f.submitted_at"),
            ", 'late', f.late, 'points', f.points, 'maxPoints', f.max_points, 'passed', f.passed)"
        ),
        "$6",
        "$7"
    ))
    .bind(actor)
    .bind(class_id)
    .bind(term)
    .bind(state)
    .bind(assignment_id)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// `SubmissionDetail`. Người gọi đã kiểm quyền trên lần nộp.
pub(crate) async fn detail_of(db: &mut PgConnection, actor: Uuid, submission_id: Uuid) -> Result<Value, StoreError> {
    let mut found = submission::json_of(db, submission_id).await?;
    let extra: Value = sqlx::query_scalar(concat!(
        "select jsonb_build_object('classId', e.class_id, 'fullName', u.full_name, 'assignmentTitle', t.title,
           'instructions', t.instructions, 'rubric', t.rubric, 'passPercent', t.pass_percent,
           'gradedBy', (select g.full_name from users g where g.id = s.graded_by),
           'draft', (select jsonb_build_object('scores', m.scores, 'comment', m.comment) from submission_marks m
                     where m.submission_id = s.id and m.marker_id = $1 and m.kind = 'instructor'),
           'canGrade', s.state = 'submitted' and e.user_id <> $1 and ",
        is_staff!("e.class_id", "and s.role = 'instructor'"),
        ",
           'previous', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'number', p.number, 'state', p.state,
                          'points', p.points, 'feedback', p.feedback) order by p.number desc), '[]'::jsonb)
                        from submissions p where p.enrollment_id = s.enrollment_id
                          and p.assignment_id = s.assignment_id and p.number < s.number))
         from submissions s
         join enrollments e on e.id = s.enrollment_id
         join users u on u.id = e.user_id
         join assignments t on t.id = s.assignment_id
         where s.id = $2"
    ))
    .bind(actor)
    .bind(submission_id)
    .fetch_one(&mut *db)
    .await?;
    // Người chấm thấy điểm và nhận xét của bạn học ngay cả khi chưa chốt.
    let peers: Value = sqlx::query_scalar(
        "select coalesce(jsonb_agg(jsonb_build_object('scores', m.scores, 'comment', m.comment)
                  order by m.done_at, m.marker_id), '[]'::jsonb)
         from submission_marks m where m.submission_id = $1 and m.kind = 'peer' and m.done_at is not null",
    )
    .bind(submission_id)
    .fetch_one(db)
    .await?;
    if let (Some(found), Value::Object(extra)) = (found.as_object_mut(), extra) {
        found.extend(extra);
        found.insert("peerComments".into(), peers);
    }
    Ok(found)
}

/// (ghi danh, lớp) của lần nộp đã gửi mà `actor` là nhân sự; bài của chính mình coi như không có.
async fn reachable(db: &mut PgConnection, actor: Uuid, submission_id: Uuid) -> Result<(Uuid, Uuid), StoreError> {
    sqlx::query_as(concat!(
        "select e.id, e.class_id from submissions s join enrollments e on e.id = s.enrollment_id
         where s.id = $2 and e.user_id <> $1 and e.withdrawn_at is null and s.state <> 'draft' and ",
        is_staff!("e.class_id", "")
    ))
    .bind(actor)
    .bind(submission_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

pub async fn detail(pool: &PgPool, actor: Uuid, submission_id: Uuid) -> Result<Value, StoreError> {
    let mut db = pool.acquire().await?;
    reachable(&mut db, actor, submission_id).await?;
    detail_of(&mut db, actor, submission_id).await
}

/// Khóa ghi danh rồi lần nộp, chỉ giảng viên, chỉ bài đang chờ chấm. Trả (ghi danh, đề, thang điểm).
async fn lock_waiting(
    db: &mut PgConnection,
    actor: Uuid,
    submission_id: Uuid,
) -> Result<(Uuid, Uuid, Value), StoreError> {
    let (enrollment, _) = reachable(db, actor, submission_id).await?;
    staff::lock_enrollment(db, actor, enrollment, Role::Instructor).await?;
    let (assignment, waiting, rubric): (Uuid, bool, Value) = sqlx::query_as(
        "select s.assignment_id, s.state = 'submitted', t.rubric
         from submissions s join assignments t on t.id = s.assignment_id
         where s.id = $1 and s.enrollment_id = $2 for update of s",
    )
    .bind(submission_id)
    .bind(enrollment)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)?;
    if !waiting {
        return Err(StoreError::Conflict);
    }
    Ok((enrollment, assignment, rubric))
}

/// Điểm nháp, học viên chưa thấy.
pub async fn save_mark(
    pool: &PgPool,
    actor: Uuid,
    submission_id: Uuid,
    scores: &Value,
    comment: &str,
) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let (.., rubric) = lock_waiting(&mut tx, actor, submission_id).await?;
    check_scores(&rubric, scores, false)?;
    sqlx::query(
        "insert into submission_marks (submission_id, marker_id, kind, scores, comment)
         values ($1, $2, 'instructor', $3, $4)
         on conflict (submission_id, marker_id) do update
           set kind = excluded.kind, scores = excluded.scores, comment = excluded.comment, done_at = null",
    )
    .bind(submission_id)
    .bind(actor)
    .bind(scores)
    .bind(comment)
    .execute(&mut *tx)
    .await?;
    audit::record(&mut tx, Some(actor), None, "submission.mark_saved", "submission", &submission_id.to_string(), json!({}))
        .await?;
    tx.commit().await?;
    Ok(())
}

/// Chốt điểm (`outcome` = `grade`) hoặc trả lại. Máy chủ cộng điểm và quyết đạt, ghi bằng chứng, báo học viên.
pub async fn grade(
    pool: &PgPool,
    actor: Uuid,
    submission_id: Uuid,
    give_back: bool,
    scores: &Value,
    feedback: &str,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (enrollment, assignment, rubric) = lock_waiting(&mut tx, actor, submission_id).await?;
    let total = check_scores(&rubric, scores, !give_back)?;
    if give_back && feedback.trim().is_empty() {
        return Err(StoreError::Invalid { field: "feedback", message: "Trả lại bài cần có nhận xét." });
    }
    let points = (!give_back).then_some(total);
    sqlx::query(
        "update submissions s set state = (case when $2::int is null then 'returned' else 'graded' end)::submission_state,
                scores = $3, points = $2, feedback = $4, graded_by = $5, graded_at = now(),
                passed = $2::int8 * 100 >= s.max_points::int8 * t.pass_percent, row_version = s.row_version + 1
         from assignments t where s.id = $1 and t.id = s.assignment_id",
    )
    .bind(submission_id)
    .bind(points)
    .bind(scores)
    .bind(feedback)
    .bind(actor)
    .execute(&mut *tx)
    .await?;
    if !give_back {
        evidence::from_assignment(&mut tx, enrollment, assignment, false).await?;
    }
    jobs::enqueue(&mut tx, jobs::SUBMISSION_REVIEWED, json!({ "submission_id": submission_id })).await?;
    let detail = json!({ "points": points, "returned": give_back });
    audit::record(&mut tx, Some(actor), None, "submission.graded", "submission", &submission_id.to_string(), detail).await?;
    let found = detail_of(&mut tx, actor, submission_id).await?;
    tx.commit().await?;
    Ok(found)
}

/// Người nhận thư chấm bài: (email, họ tên, tên bài, bị trả lại).
pub async fn notice(pool: &PgPool, submission_id: Uuid) -> Result<Option<(String, String, String, bool)>, StoreError> {
    Ok(sqlx::query_as(
        "select u.email::text, u.full_name, t.title, s.state = 'returned'
         from submissions s join enrollments e on e.id = s.enrollment_id join users u on u.id = e.user_id
         join assignments t on t.id = s.assignment_id
         where s.id = $1 and s.state in ('graded', 'returned') and e.withdrawn_at is null",
    )
    .bind(submission_id)
    .fetch_optional(pool)
    .await?)
}
