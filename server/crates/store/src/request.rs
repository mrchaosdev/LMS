//! Yêu cầu của học viên: phúc khảo, khiếu nại điều kiện, xin gia hạn, học bù, sửa tên. Phía người gửi.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, audit};

/// `LearnerRequest` của dòng `r`, ghi danh `e`, lớp `c`.
macro_rules! request_json {
    () => {
        concat!(
            "jsonb_build_object('id', r.id, 'kind', r.kind, 'enrollmentId', r.enrollment_id, 'classTitle', c.title,
               'subject', case r.kind
                  when 'exam' then (select x.title from attempts a join exams x on x.id = a.exam_id where a.id = r.attempt_id)
                  when 'assignment' then (select t.title from submissions s join assignments t on t.id = s.assignment_id
                                          where s.id = r.submission_id)
                  when 'criterion' then (select k.label from criteria k where k.id = r.criterion_id)
                  when 'makeup' then (select 'Buổi ' || to_char(k.starts_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY HH24:MI')
                                      from class_sessions k where k.id = r.session_id)
                  when 'extension' then 'Gia hạn khóa học'
                  else 'Tên trên chứng chỉ' end,
               'reason', r.reason, 'wantedName', r.wanted, 'state', r.state, 'dueAt', ",
            utc!("r.due_at"),
            ", 'response', r.response, 'handledAt', ",
            utc!("r.handled_at"),
            ", 'createdAt', ",
            utc!("r.created_at"),
            ")"
        )
    };
}
pub(crate) use request_json;

pub struct NewRequest<'a> {
    pub kind: &'a str,
    pub target: Option<Uuid>,
    pub reason: &'a str,
    pub wanted: Option<&'a str>,
}

/// Điều kiện được gửi theo loại. `$1` ghi danh, `$2` đối tượng.
fn allowed(kind: &str) -> &'static str {
    match kind {
        "exam" => {
            "select exists (select 1 from attempts a where a.id = $2 and a.enrollment_id = $1 and a.status = 'graded'
               and coalesce(a.graded_at, a.submitted_at) > now() - interval '7 days')"
        }
        "assignment" => {
            "select exists (select 1 from submissions s where s.id = $2 and s.enrollment_id = $1 and s.state = 'graded'
               and s.graded_at > now() - interval '7 days')"
        }
        "criterion" => {
            "select exists (select 1 from enrollments e join classes c on c.id = e.class_id
               join criteria k on k.version_id = c.version_id
               where e.id = $1 and k.id = $2 and not exists (select 1 from evidence_current v
                 where v.enrollment_id = e.id and v.criterion_id = k.id and v.status in ('met', 'exempt')))"
        }
        "makeup" => {
            "select exists (select 1 from attendance a join class_sessions k on k.id = a.session_id
               join enrollments e on e.id = a.enrollment_id and e.class_id = k.class_id
               where a.enrollment_id = $1 and a.session_id = $2 and not a.present)"
        }
        "extension" => {
            "select $2::uuid is null and exists (select 1 from enrollments e join classes c on c.id = e.class_id
               where e.id = $1 and c.kind = 'self_paced' and e.expires_at > now() - interval '30 days')"
        }
        _ => {
            "select $2::uuid is null and exists (select 1 from certificates t
               where t.enrollment_id = $1 and t.status = 'valid')"
        }
    }
}

async fn view(db: &mut PgConnection, request_id: Uuid) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(concat!(
        "select ",
        request_json!(),
        " from learner_requests r join enrollments e on e.id = r.enrollment_id join classes c on c.id = e.class_id
          where r.id = $1"
    ))
    .bind(request_id)
    .fetch_one(db)
    .await?)
}

pub async fn create(pool: &PgPool, user_id: Uuid, enrollment_id: Uuid, new: &NewRequest<'_>) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let cancelled: bool = sqlx::query_scalar(
        "select c.cancelled_at is not null from enrollments e join classes c on c.id = e.class_id
         where e.id = $2 and e.user_id = $1 and e.withdrawn_at is null for no key update of e",
    )
    .bind(user_id)
    .bind(enrollment_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    if cancelled {
        return Err(StoreError::ClassCancelled);
    }
    let fine: bool = sqlx::query_scalar(allowed(new.kind))
        .bind(enrollment_id)
        .bind(new.target)
        .fetch_one(&mut *tx)
        .await?;
    if !fine {
        return Err(StoreError::Invalid { field: "targetId", message: "Chưa đủ điều kiện gửi yêu cầu này." });
    }
    let target = |kind: &str| new.target.filter(|_| new.kind == kind);
    let id: Uuid = sqlx::query_scalar(
        "insert into learner_requests (kind, enrollment_id, attempt_id, submission_id, criterion_id, session_id, reason, wanted)
         values ($1::request_kind, $2, $3, $4, $5, $6, $7, $8) on conflict do nothing returning id",
    )
    .bind(new.kind)
    .bind(enrollment_id)
    .bind(target("exam"))
    .bind(target("assignment"))
    .bind(target("criterion"))
    .bind(target("makeup"))
    .bind(new.reason)
    .bind(new.wanted)
    .fetch_optional(&mut *tx)
    .await?
    // Đã có một yêu cầu đang mở cho đúng việc này.
    .ok_or(StoreError::Conflict)?;
    let detail = json!({ "kind": new.kind, "enrollmentId": enrollment_id });
    audit::record(&mut tx, Some(user_id), None, "request.created", "request", &id.to_string(), detail).await?;
    let found = view(&mut tx, id).await?;
    tx.commit().await?;
    Ok(found)
}

pub async fn list_mine(pool: &PgPool, user_id: Uuid, page: Paging) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(listing!(
        "select r.id, r.created_at from learner_requests r join enrollments e on e.id = r.enrollment_id
         where e.user_id = $1",
        "created_at desc, id desc",
        concat!(
            "(select ",
            request_json!(),
            " from learner_requests r join enrollments e on e.id = r.enrollment_id join classes c on c.id = e.class_id
              where r.id = f.id)"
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

pub async fn cancel(pool: &PgPool, user_id: Uuid, request_id: Uuid) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let open: bool = sqlx::query_scalar(
        "select r.state = 'open' from learner_requests r join enrollments e on e.id = r.enrollment_id
         where r.id = $2 and e.user_id = $1 for update of r",
    )
    .bind(user_id)
    .bind(request_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    if !open {
        return Err(StoreError::Conflict);
    }
    sqlx::query("update learner_requests set state = 'cancelled', handled_at = now() where id = $1")
        .bind(request_id)
        .execute(&mut *tx)
        .await?;
    audit::record(&mut tx, Some(user_id), None, "request.cancelled", "request", &request_id.to_string(), json!({})).await?;
    tx.commit().await?;
    Ok(())
}

/// Người nhận thư đã xử lý: (email, họ tên, lớp, chấp nhận).
pub async fn notice(pool: &PgPool, request_id: Uuid) -> Result<Option<(String, String, String, bool)>, StoreError> {
    Ok(sqlx::query_as(
        "select u.email::text, u.full_name, c.title, r.state = 'accepted'
         from learner_requests r join enrollments e on e.id = r.enrollment_id join users u on u.id = e.user_id
         join classes c on c.id = e.class_id
         where r.id = $1 and r.state in ('accepted', 'rejected') and u.disabled_at is null",
    )
    .bind(request_id)
    .fetch_optional(pool)
    .await?)
}
