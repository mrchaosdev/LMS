//! Hàng chờ yêu cầu. Điều phối viên của lớp và quản trị; người đã chấm hoặc đã ghi không được quyết.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, request::request_json, review_work};

/// `$1` không phải chủ yêu cầu và không phải người đã chấm hay ghi điều đang bị khiếu nại. Dòng `r`, `e`.
macro_rules! may_decide {
    () => {
        "(e.user_id <> $1
          and not exists (select 1 from attempts a where a.id = r.attempt_id and a.graded_by = $1)
          and not exists (select 1 from submissions s where s.id = r.submission_id and s.graded_by = $1)
          and not exists (select 1 from evidence_current v where v.enrollment_id = r.enrollment_id
                          and v.criterion_id = r.criterion_id and v.recorded_by = $1))"
    };
}
pub(crate) use may_decide;

/// `RequestRow` thêm vào `LearnerRequest`.
macro_rules! row_json {
    () => {
        concat!(
            request_json!(),
            " || jsonb_build_object('classId', c.id, 'fullName', u.full_name,
                   'overdue', r.state = 'open' and r.due_at < now())"
        )
    };
}

macro_rules! joined {
    () => {
        "learner_requests r join enrollments e on e.id = r.enrollment_id join classes c on c.id = e.class_id
         join users u on u.id = e.user_id"
    };
}

pub struct Filter<'a> {
    pub term: &'a str,
    pub state: Option<&'a str>,
    pub kind: Option<&'a str>,
    pub class_id: Option<Uuid>,
}

/// Gần hạn trả lời trước. Không điều phối lớp nào và không phải quản trị thì `Forbidden`.
pub async fn list(pool: &PgPool, actor: Uuid, filter: &Filter<'_>, page: Paging) -> Result<Value, StoreError> {
    let allowed: bool = sqlx::query_scalar(concat!(
        "select ",
        is_admin!(),
        " or exists (select 1 from class_staff s join memberships m on m.user_id = s.user_id and m.role = s.role
              and m.organization_id is null where s.user_id = $1 and s.role = 'coordinator')"
    ))
    .bind(actor)
    .fetch_one(pool)
    .await?;
    if !allowed {
        return Err(StoreError::Forbidden);
    }
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select r.id, r.due_at from ",
            joined!(),
            " where ($3::text is null or r.state::text = $3) and ($4::text is null or r.kind::text = $4)
              and ($5::uuid is null or c.id = $5) and ",
            is_staff!("e.class_id", "and s.role = 'coordinator'"),
            " and ",
            contains_text!("u.full_name", "$2")
        ),
        "due_at, id",
        concat!("(select ", row_json!(), " from ", joined!(), " where r.id = f.id)"),
        "$6",
        "$7"
    ))
    .bind(actor)
    .bind(filter.term)
    .bind(filter.state)
    .bind(filter.kind)
    .bind(filter.class_id)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// `RequestDetail`.
pub(crate) async fn detail_of(db: &mut PgConnection, actor: Uuid, request_id: Uuid) -> Result<Value, StoreError> {
    let (mut found, submission): (Value, Option<Uuid>) = sqlx::query_as(concat!(
        "select ",
        row_json!(),
        " || jsonb_build_object('email', u.email, 'canDecide', r.state = 'open' and ",
        may_decide!(),
        ",
          'released', exists (select 1 from decisions d where d.enrollment_id = e.id),
          'handledBy', (select h.full_name from users h where h.id = r.handled_by),
          'expiresAt', ",
        utc!("e.expires_at"),
        ",
          'change', (select jsonb_build_object('oldPoints', g.old_points, 'newPoints', g.new_points,
                       'oldPassed', g.old_passed, 'newPassed', g.new_passed)
                     from grade_changes g where g.request_id = r.id order by g.id desc limit 1),
          'attempt', (select jsonb_build_object('score', coalesce(a.score, 0), 'maxScore', a.max_score,
              'passPercent', x.pass_percent,
              'questions', (select coalesce(jsonb_agg(jsonb_build_object('questionId', q.question_id,
                    'position', q.position, 'kind', q.kind, 'prompt', q.prompt, 'options', q.options,
                    'answer', coalesce(an.value, '[]'::jsonb), 'correct', coalesce(q.answer_key, '[]'::jsonb),
                    'points', coalesce(an.points, 0), 'maxPoints', q.points) order by q.position), '[]'::jsonb)
                  from attempt_questions q
                  left join answers an on an.attempt_id = q.attempt_id and an.question_id = q.question_id
                  where q.attempt_id = a.id))
            from attempts a join exams x on x.id = a.exam_id where a.id = r.attempt_id),
          'evidence', (select coalesce(jsonb_agg(jsonb_build_object('status', v.status, 'detail', v.detail,
                           'note', v.reason, 'recordedBy', w.full_name, 'recordedAt', ",
        utc!("v.recorded_at"),
        ") order by v.id desc), '[]'::jsonb)
              from evidence v left join users w on w.id = v.recorded_by
              where v.enrollment_id = r.enrollment_id and v.criterion_id = r.criterion_id)),
          r.submission_id
         from ",
        joined!(),
        " where r.id = $2 and ",
        is_staff!("e.class_id", "and s.role = 'coordinator'")
    ))
    .bind(actor)
    .bind(request_id)
    .fetch_optional(&mut *db)
    .await?
    .ok_or(StoreError::NotFound)?;
    let submission = match submission {
        Some(id) => review_work::detail_of(db, actor, id).await?,
        None => Value::Null,
    };
    if let Some(found) = found.as_object_mut() {
        found.insert("submission".into(), submission);
    } else {
        return Ok(json!({}));
    }
    Ok(found)
}

pub async fn detail(pool: &PgPool, actor: Uuid, request_id: Uuid) -> Result<Value, StoreError> {
    detail_of(&mut *pool.acquire().await?, actor, request_id).await
}
