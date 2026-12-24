//! Bảng điều khiển của quản trị: việc cần để ý, mọi chứng chỉ và việc nền hỏng.
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use crate::{Paging, StoreError, account::require_admin, audit, jobs};

/// Việc đã hết lượt thử và không còn ai đang giữ. `$tries` là số lượt tối đa.
macro_rules! failed_job {
    ($tries:literal) => {
        concat!("j.done_at is null and j.tries >= ", $tries, " and (j.locked_until is null or j.locked_until < now())")
    };
}

/// Mỗi số ứng với một danh sách mở được.
pub async fn overview(pool: &PgPool, actor: Uuid) -> Result<Value, StoreError> {
    require_admin(&mut *pool.acquire().await?, actor).await?;
    Ok(sqlx::query_scalar(concat!(
        "select jsonb_build_object(
           'users', (select count(*) from users where disabled_at is null),
           'disabledUsers', (select count(*) from users where disabled_at is not null),
           'newRegistrations', (select count(*) from registrations where status = 'new'),
           'runningClasses', (select count(*) from classes where cancelled_at is null and ",
        today!(),
        " between starts_on and ends_on),
           'upcomingClasses', (select count(*) from classes where cancelled_at is null and starts_on > ",
        today!(),
        "),
           'waitingGrading', (select coalesce(jsonb_agg(jsonb_build_object('classId', w.id, 'classCode', w.code,
                 'classTitle', w.title, 'count', w.n) order by w.oldest, w.id), '[]'::jsonb)
               from (select cl.id, cl.code, cl.title, count(*) as n, min(a.submitted_at) as oldest
                     from attempts a
                     join enrollments e on e.id = a.enrollment_id
                     join classes cl on cl.id = e.class_id
                     where a.status = 'submitted' and e.user_id <> $1 and e.withdrawn_at is null and cl.cancelled_at is null
                     group by cl.id order by oldest, cl.id limit 5) w),
           'readyToRelease', (select coalesce(jsonb_agg(jsonb_build_object('classId', r.id, 'classCode', r.code,
                 'classTitle', r.title, 'count', r.n) order by r.n desc, r.id), '[]'::jsonb)
               from (select cl.id, cl.code, cl.title, count(*) as n
                     from enrollments e join classes cl on cl.id = e.class_id
                     where e.withdrawn_at is null and cl.cancelled_at is null
                       and not exists (select 1 from decisions d where d.enrollment_id = e.id) and not ",
        has_open_requirement!(),
        "            group by cl.id order by n desc, cl.id limit 5) r),
           'validCertificates', (select count(*) from certificates where status = 'valid'),
           'failedJobs', (select count(*) from jobs j where ",
        failed_job!("$2"),
        "))"
    ))
    .bind(actor)
    .bind(jobs::MAX_TRIES)
    .fetch_one(pool)
    .await?)
}

/// Bộ lọc dùng chung: `$1` từ khóa, `$2` tình trạng.
macro_rules! certificates_filtered {
    () => {
        concat!(
            "select t.id, t.issued_at, t.public_code, t.status, t.status_reason, t.expires_on, t.holder_name as full_name, u.email,
                    cl.id as class_id, cl.code as class_code, co.title as course_title
             from certificates t
             join enrollments e on e.id = t.enrollment_id
             join users u on u.id = e.user_id
             join classes cl on cl.id = e.class_id
             join course_versions v on v.id = cl.version_id
             join courses co on co.id = v.course_id
             where ($2::text is null or t.status::text = $2) and ",
            contains_text!("concat_ws(' ', t.public_code, t.holder_name, u.email, cl.code)", "$1")
        )
    };
}

/// Cột: mã, tình trạng, lý do, họ tên, email, lớp, khóa, ngày cấp, hết hạn.
pub async fn export_certificates(
    pool: &PgPool,
    actor: Uuid,
    term: &str,
    status: Option<&str>,
) -> Result<audit::Rows, StoreError> {
    require_admin(&mut *pool.acquire().await?, actor).await?;
    let rows = sqlx::query_scalar(concat!(
        "select array[f.public_code, f.status::text, f.status_reason, f.full_name, f.email, f.class_code,
                f.course_title, to_char(f.issued_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD'), f.expires_on::text]
         from (",
        certificates_filtered!(),
        ") f order by f.issued_at desc, f.id desc limit $3"
    ))
    .bind(term)
    .bind(status)
    .bind(audit::EXPORT_FETCH)
    .fetch_all(pool)
    .await?;
    audit::exported(pool, actor, "certificates", rows).await
}

/// Mọi chứng chỉ, mới cấp trước.
pub async fn certificates(
    pool: &PgPool,
    actor: Uuid,
    term: &str,
    status: Option<&str>,
    page: Paging,
) -> Result<Value, StoreError> {
    require_admin(&mut *pool.acquire().await?, actor).await?;
    Ok(sqlx::query_scalar(listing!(
        certificates_filtered!(),
        "issued_at desc, id desc",
        concat!(
            "jsonb_build_object('publicCode', f.public_code, 'status', f.status, 'statusReason', f.status_reason,
               'fullName', f.full_name, 'email', f.email, 'classId', f.class_id, 'classCode', f.class_code,
               'courseTitle', f.course_title, 'expiresOn', f.expires_on, 'issuedAt', ",
            utc!("f.issued_at"),
            ")"
        ),
        "$3",
        "$4"
    ))
    .bind(term)
    .bind(status)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// Hỏng gần nhất trước. Không đưa `payload` ra ngoài: chỉ tra người nhận từ đó.
pub async fn failed_jobs(pool: &PgPool, actor: Uuid, page: Paging) -> Result<Value, StoreError> {
    require_admin(&mut *pool.acquire().await?, actor).await?;
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select j.id, j.kind, j.tries, j.run_at, left(j.last_error, 500) as error, coalesce(
                 (select u.email from users u where u.id::text = j.payload->>'user_id'),
                 (select u.email from enrollments e join users u on u.id = e.user_id
                  where e.id::text = j.payload->>'enrollment_id'),
                 (select r.email from registrations r where r.id::text = j.payload->>'registration_id'),
                 (select s.assignee_email from seats s where s.id::text = j.payload->>'seat_id')) as recipient
             from jobs j where ",
            failed_job!("$1")
        ),
        "run_at desc, id desc",
        concat!(
            "jsonb_build_object('id', f.id, 'kind', f.kind, 'tries', f.tries, 'error', f.error,
               'recipient', f.recipient, 'runAt', ",
            utc!("f.run_at"),
            ")"
        ),
        "$2",
        "$3"
    ))
    .bind(jobs::MAX_TRIES)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// Xếp lại một việc đã hỏng. Chưa hỏng hoặc đã xong thì `Conflict`.
pub async fn retry_job(pool: &PgPool, actor: Uuid, job_id: i64) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    require_admin(&mut tx, actor).await?;
    let failed: bool =
        sqlx::query_scalar(concat!("select ", failed_job!("$2"), " from jobs j where j.id = $1 for update"))
            .bind(job_id)
            .bind(jobs::MAX_TRIES)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or(StoreError::NotFound)?;
    if !failed {
        return Err(StoreError::Conflict);
    }
    sqlx::query("update jobs set tries = 0, run_at = now(), locked_until = null, last_error = null where id = $1")
        .bind(job_id)
        .execute(&mut *tx)
        .await?;
    audit::record(&mut tx, Some(actor), None, "job.retried", "job", &job_id.to_string(), json!({})).await?;
    tx.commit().await?;
    Ok(())
}
