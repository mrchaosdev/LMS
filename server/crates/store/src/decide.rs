//! Chấp nhận hoặc từ chối một yêu cầu, trọn trong một transaction. Điểm đã chốt chỉ đổi ở đây: trigger đòi
//! yêu cầu đã chấp nhận và `lms.request_id`.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{StoreError, audit, certificate, evidence, jobs, release, request_review};

pub struct Decision<'a> {
    pub accept: bool,
    pub response: &'a str,
    /// (mã câu, điểm mới), mã không trùng.
    pub grades: &'a [(Uuid, i32)],
    pub scores: Option<&'a Value>,
    pub expires_at: Option<OffsetDateTime>,
}

#[derive(sqlx::FromRow)]
struct Open {
    kind: String,
    enrollment_id: Uuid,
    attempt_id: Option<Uuid>,
    submission_id: Option<Uuid>,
    criterion_id: Option<Uuid>,
    session_id: Option<Uuid>,
    wanted: Option<String>,
    open: bool,
    allowed: bool,
    released: bool,
    gone: bool,
}

fn invalid(field: &'static str, message: &'static str) -> StoreError {
    StoreError::Invalid { field, message }
}

pub async fn decide(pool: &PgPool, actor: Uuid, request_id: Uuid, decision: &Decision<'_>) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    // Khóa ghi danh trước yêu cầu, cùng thứ tự với công bố. Hai người cùng xử lý thì người sau đợi ở đây.
    sqlx::query_scalar::<_, Uuid>(concat!(
        "select e.id from learner_requests r join enrollments e on e.id = r.enrollment_id
         where r.id = $2 and ",
        is_staff!("e.class_id", "and s.role = 'coordinator'"),
        " for no key update of e"
    ))
    .bind(actor)
    .bind(request_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    let found: Open = sqlx::query_as(concat!(
        "select r.kind::text as kind, r.enrollment_id, r.attempt_id, r.submission_id, r.criterion_id, r.session_id,
                r.wanted, r.state = 'open' as open, ",
        request_review::may_decide!(),
        " as allowed, exists (select 1 from decisions d where d.enrollment_id = e.id) as released,
                e.withdrawn_at is not null or c.cancelled_at is not null as gone
         from learner_requests r join enrollments e on e.id = r.enrollment_id join classes c on c.id = e.class_id
         where r.id = $2 for update of r"
    ))
    .bind(actor)
    .bind(request_id)
    .fetch_one(&mut *tx)
    .await?;
    if !found.allowed {
        return Err(StoreError::Forbidden);
    }
    if !found.open || (decision.accept && found.gone) {
        return Err(StoreError::Conflict);
    }
    if !decision.accept && decision.response.is_empty() {
        return Err(invalid("response", "Từ chối cần nêu lý do."));
    }
    let state = if decision.accept { "accepted" } else { "rejected" };
    sqlx::query(
        "update learner_requests set state = $2::request_state, response = $3, handled_by = $4, handled_at = now()
         where id = $1",
    )
    .bind(request_id)
    .bind(state)
    .bind(decision.response)
    .bind(actor)
    .execute(&mut *tx)
    .await?;
    if decision.accept {
        sqlx::query("select set_config('lms.request_id', $1::uuid::text, true)")
            .bind(request_id)
            .execute(&mut *tx)
            .await?;
        apply(&mut tx, actor, request_id, &found, decision).await?;
    }
    jobs::enqueue(&mut tx, jobs::REQUEST_HANDLED, json!({ "request_id": request_id })).await?;
    let detail = json!({ "kind": found.kind, "accepted": decision.accept, "enrollmentId": found.enrollment_id });
    audit::record(&mut tx, Some(actor), None, "request.decided", "request", &request_id.to_string(), detail).await?;
    let view = request_review::detail_of(&mut tx, actor, request_id).await?;
    tx.commit().await?;
    Ok(view)
}

async fn apply(
    db: &mut PgConnection,
    actor: Uuid,
    request_id: Uuid,
    found: &Open,
    decision: &Decision<'_>,
) -> Result<(), StoreError> {
    let change = Change { actor, request_id, released: found.released };
    match found.kind.as_str() {
        "exam" => change.exam(db, found.attempt_id.ok_or(StoreError::NotFound)?, decision.grades).await?,
        "assignment" => {
            change.assignment(db, found.submission_id.ok_or(StoreError::NotFound)?, decision.scores).await?;
        }
        "criterion" => {
            let note = if decision.response.is_empty() { "Chấp nhận khiếu nại." } else { decision.response };
            sqlx::query(
                "insert into evidence (enrollment_id, criterion_id, status, reason, recorded_by)
                 values ($1, $2, 'met', $3, $4)",
            )
            .bind(found.enrollment_id)
            .bind(found.criterion_id)
            .bind(note)
            .bind(actor)
            .execute(&mut *db)
            .await?;
        }
        "extension" => {
            let until = decision.expires_at.ok_or_else(|| invalid("expiresAt", "Cần ngày hết hạn mới."))?;
            let updated = sqlx::query(
                "update enrollments set expires_at = $2 where id = $1 and $2 > now() and $2 > coalesce(expires_at, now())",
            )
            .bind(found.enrollment_id)
            .bind(until)
            .execute(&mut *db)
            .await?;
            if updated.rows_affected() == 0 {
                return Err(invalid("expiresAt", "Ngày mới phải sau hạn hiện tại."));
            }
        }
        "makeup" => {
            sqlx::query(
                "insert into attendance (session_id, enrollment_id, present, recorded_by) values ($1, $2, true, $3)
                 on conflict (session_id, enrollment_id) do update
                   set present = true, recorded_by = excluded.recorded_by, recorded_at = now()",
            )
            .bind(found.session_id)
            .bind(found.enrollment_id)
            .bind(actor)
            .execute(&mut *db)
            .await?;
            evidence::from_attendance(db, &[found.enrollment_id], true).await?;
        }
        _ => {
            let name = found.wanted.as_deref().ok_or_else(|| invalid("wantedName", "Yêu cầu thiếu tên."))?;
            let valid: Uuid = sqlx::query_scalar(
                "select id from certificates where enrollment_id = $1 and status = 'valid' for update",
            )
            .bind(found.enrollment_id)
            .fetch_optional(&mut *db)
            .await?
            .ok_or(StoreError::Conflict)?;
            certificate::replace(db, actor, valid, name, "Sửa tên theo yêu cầu của học viên.").await?;
        }
    }
    if found.released {
        flip(db, actor, request_id, found.enrollment_id).await?;
    }
    Ok(())
}

struct Change {
    actor: Uuid,
    request_id: Uuid,
    released: bool,
}

impl Change {
    /// Sau công bố điểm mới không được làm kết quả xấu đi.
    fn not_worse(&self, old: i32, new: i32) -> Result<(), StoreError> {
        if self.released && new < old {
            return Err(invalid("accept", "Kết quả đã công bố chỉ được sửa cho tốt lên."));
        }
        Ok(())
    }

    async fn log(
        &self,
        db: &mut PgConnection,
        target: (Option<Uuid>, Option<Uuid>),
        points: (i32, i32),
        passed: (bool, bool),
    ) -> Result<(), StoreError> {
        sqlx::query(
            "insert into grade_changes (request_id, attempt_id, submission_id, old_points, new_points,
                                        old_passed, new_passed, changed_by)
             values ($1, $2, $3, $4, $5, $6, $7, $8)",
        )
        .bind(self.request_id)
        .bind(target.0)
        .bind(target.1)
        .bind(points.0)
        .bind(points.1)
        .bind(passed.0)
        .bind(passed.1)
        .bind(self.actor)
        .execute(db)
        .await?;
        Ok(())
    }

    async fn exam(&self, db: &mut PgConnection, attempt_id: Uuid, grades: &[(Uuid, i32)]) -> Result<(), StoreError> {
        if grades.is_empty() {
            return Err(invalid("grades", "Cần nêu điểm mới của ít nhất một câu."));
        }
        let (old, max, pass_percent): (i32, i32, i32) = sqlx::query_as(
            "select a.score, a.max_score, x.pass_percent from attempts a join exams x on x.id = a.exam_id
             where a.id = $1 and a.status = 'graded' for update of a",
        )
        .bind(attempt_id)
        .fetch_optional(&mut *db)
        .await?
        .ok_or(StoreError::Conflict)?;
        let (ids, points): (Vec<Uuid>, Vec<i32>) = grades.iter().copied().unzip();
        // Chỉ câu đã có câu trả lời mới đổi điểm được.
        let (matched, delta): (i64, i64) = sqlx::query_as(
            "select count(*), coalesce(sum(g.points - coalesce(an.points, 0)), 0)::int8
             from unnest($2::uuid[], $3::int4[]) g(question_id, points)
             join attempt_questions q on q.attempt_id = $1 and q.question_id = g.question_id and g.points <= q.points
             join answers an on an.attempt_id = q.attempt_id and an.question_id = q.question_id",
        )
        .bind(attempt_id)
        .bind(&ids)
        .bind(&points)
        .fetch_one(&mut *db)
        .await?;
        if usize::try_from(matched).ok() != Some(grades.len()) {
            return Err(invalid("grades", "Có câu không thuộc lượt thi, chưa trả lời, hoặc điểm quá mức tối đa."));
        }
        let new = i32::try_from(i64::from(old) + delta).map_err(|_| invalid("grades", "Điểm không hợp lệ."))?;
        self.not_worse(old, new)?;
        let passes = |score: i32| i64::from(score) * 100 >= i64::from(max) * i64::from(pass_percent);
        self.log(db, (Some(attempt_id), None), (old, new), (passes(old), passes(new))).await?;
        sqlx::query(
            "update answers an set points = g.points from unnest($2::uuid[], $3::int4[]) g(question_id, points)
             where an.attempt_id = $1 and an.question_id = g.question_id",
        )
        .bind(attempt_id)
        .bind(&ids)
        .bind(&points)
        .execute(&mut *db)
        .await?;
        sqlx::query("update attempts set score = $2 where id = $1")
            .bind(attempt_id)
            .bind(new)
            .execute(&mut *db)
            .await?;
        evidence::from_exam(db, attempt_id, self.released).await
    }

    async fn assignment(&self, db: &mut PgConnection, submission_id: Uuid, scores: Option<&Value>) -> Result<(), StoreError> {
        let scores = scores.ok_or_else(|| invalid("scores", "Cần chấm lại đủ mọi tiêu chí."))?;
        let (enrollment, assignment, rubric, old, max, pass_percent, old_passed): (Uuid, Uuid, Value, i32, i32, i32, bool) =
            sqlx::query_as(
                "select s.enrollment_id, s.assignment_id, t.rubric, s.points, s.max_points, t.pass_percent, s.passed
                 from submissions s join assignments t on t.id = s.assignment_id
                 where s.id = $1 and s.state = 'graded' for update of s",
            )
            .bind(submission_id)
            .fetch_optional(&mut *db)
            .await?
            .ok_or(StoreError::Conflict)?;
        let new = crate::review_work::check_scores(&rubric, scores, true)?;
        self.not_worse(old, new)?;
        let passed = i64::from(new) * 100 >= i64::from(max) * i64::from(pass_percent);
        self.log(db, (None, Some(submission_id)), (old, new), (old_passed, passed)).await?;
        sqlx::query("update submissions set points = $2, passed = $3, scores = $4, row_version = row_version + 1 where id = $1")
            .bind(submission_id)
            .bind(new)
            .bind(passed)
            .bind(scores)
            .execute(&mut *db)
            .await?;
        evidence::from_assignment(db, enrollment, assignment, self.released).await
    }
}

/// Đã công bố là chưa đạt mà nay đủ mọi điều kiện bắt buộc thì đổi thành đạt và cấp chứng chỉ, đúng một lần.
async fn flip(db: &mut PgConnection, actor: Uuid, request_id: Uuid, enrollment_id: Uuid) -> Result<(), StoreError> {
    // Người ghi thực hành không được là người công bố: khi đó giữ người công bố cũ.
    let changed = sqlx::query(
        "update decisions d set passed = true, request_id = $2, released_at = now(),
                released_by = case when exists (select 1 from evidence_current v join criteria k on k.id = v.criterion_id
                        where v.enrollment_id = d.enrollment_id and k.kind = 'practical' and v.status <> 'missing'
                          and v.recorded_by = $3) then d.released_by else $3 end
         where d.enrollment_id = $1 and not d.passed
           and not exists (select 1 from enrollments e join classes c on c.id = e.class_id
                 join criteria k on k.version_id = c.version_id and k.required
                 left join evidence_current v on v.enrollment_id = e.id and v.criterion_id = k.id
                 where e.id = d.enrollment_id and v.status is distinct from 'met' and v.status is distinct from 'exempt')",
    )
    .bind(enrollment_id)
    .bind(request_id)
    .bind(actor)
    .execute(&mut *db)
    .await?
    .rows_affected();
    if changed == 0 {
        return Ok(());
    }
    release::issue(db, &[enrollment_id], actor).await?;
    jobs::enqueue(db, jobs::CERTIFICATE_ISSUED, json!({ "enrollment_id": enrollment_id })).await
}
