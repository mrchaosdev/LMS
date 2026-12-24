//! Hồ sơ học tập trọn đời và chứng chỉ sắp hết hạn.
use serde_json::Value;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{Paging, StoreError, account::require_admin, audit};

/// Mọi ghi danh của người `$1`, lọc theo từ khóa `$2`. Đã đạt hay chưa chỉ hỏi `course_passes`.
macro_rules! entries {
    () => {
        concat!(
            "select e.id, e.created_at, co.title as course_title, cl.code as class_code, cl.title as class_title,
                    (select o.name from organizations o where o.id = e.organization_id) as organization,
                    case when cl.kind = 'scheduled' then cl.starts_on
                         else (e.created_at at time zone 'Asia/Ho_Chi_Minh')::date end as started_on,
                    case when exists (select 1 from course_passes cp where cp.enrollment_id = e.id) then 'passed'
                         when d.enrollment_id is not null then 'failed'
                         when e.withdrawn_at is not null then 'withdrawn'
                         when e.expires_at < now() then 'expired'
                         else 'studying' end as state,
                    d.released_at, co.hours,
                    (select jsonb_build_object('publicCode', t.public_code, 'status', t.status, 'expiresOn', t.expires_on)
                     from certificates t where t.enrollment_id = e.id
                     order by (t.status = 'valid') desc, t.issued_at desc limit 1) as certificate
             from enrollments e
             join classes cl on cl.id = e.class_id
             join course_versions v on v.id = cl.version_id
             join courses co on co.id = v.course_id
             left join decisions d on d.enrollment_id = e.id
             where e.user_id = $1 and ",
            contains_text!("concat_ws(' ', co.title, cl.code, cl.title)", "$2")
        )
    };
}

/// Tính trên toàn bộ, không theo từ khóa. Mỗi khóa đã đạt tính giờ một lần.
async fn totals(pool: &PgPool, user_id: Uuid) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(concat!(
        "with passed as (select distinct course_id from course_passes where user_id = $1)
         select jsonb_build_object(
           'courses', (select count(distinct v.course_id) from enrollments e join classes cl on cl.id = e.class_id
                       join course_versions v on v.id = cl.version_id where e.user_id = $1 and e.withdrawn_at is null),
           'passed', (select count(*) from passed),
           'hours', (select coalesce(sum(c.hours), 0) from passed p join courses c on c.id = p.course_id),
           'validCertificates', (select count(*) from certificates t join enrollments e on e.id = t.enrollment_id
                       where e.user_id = $1 and t.status = 'valid'
                         and (t.expires_on is null or t.expires_on >= ",
        today!(),
        ")))"
    ))
    .bind(user_id)
    .fetch_one(pool)
    .await?)
}

/// Mới nhất trước.
pub async fn mine(pool: &PgPool, user_id: Uuid, term: &str, page: Paging) -> Result<Value, StoreError> {
    let mut listing: Value = sqlx::query_scalar(listing!(
        entries!(),
        "created_at desc, id desc",
        concat!(
            "jsonb_build_object('enrollmentId', f.id, 'courseTitle', f.course_title, 'classCode', f.class_code,
               'classTitle', f.class_title, 'organization', f.organization, 'startedOn', f.started_on,
               'state', f.state, 'releasedAt', ",
            utc!("f.released_at"),
            ", 'hours', f.hours, 'certificate', f.certificate)"
        ),
        "$3",
        "$4"
    ))
    .bind(user_id)
    .bind(term)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?;
    listing["totals"] = totals(pool, user_id).await?;
    Ok(listing)
}

/// Hồ sơ của người khác, chỉ quản trị.
pub async fn of_user(
    pool: &PgPool,
    actor: Uuid,
    user_id: Uuid,
    term: &str,
    page: Paging,
) -> Result<Value, StoreError> {
    let mut db = pool.acquire().await?;
    require_admin(&mut db, actor).await?;
    let found: bool = sqlx::query_scalar("select exists (select 1 from users where id = $1)")
        .bind(user_id)
        .fetch_one(&mut *db)
        .await?;
    if !found {
        return Err(StoreError::NotFound);
    }
    drop(db);
    mine(pool, user_id, term, page).await
}

/// Cột: khóa, mã lớp, lớp, doanh nghiệp, ngày bắt đầu, tình trạng, ngày công bố, giờ, mã chứng chỉ, hạn chứng chỉ.
pub async fn export(pool: &PgPool, user_id: Uuid) -> Result<audit::Rows, StoreError> {
    let rows = sqlx::query_scalar(concat!(
        "select array[f.course_title, f.class_code, f.class_title, f.organization, f.started_on::text, f.state,
                to_char(f.released_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD'), f.hours::text,
                f.certificate->>'publicCode', f.certificate->>'expiresOn']
         from (",
        entries!(),
        ") f order by f.created_at desc, f.id desc limit $3"
    ))
    .bind(user_id)
    .bind("")
    .bind(audit::EXPORT_FETCH)
    .fetch_all(pool)
    .await?;
    audit::exported(pool, user_id, "transcript", rows).await
}

/// Chứng chỉ của tôi hết hạn trong 90 ngày tới hoặc dưới 365 ngày trước. Gần hết hạn trước, tối đa 50.
pub async fn recertifications(pool: &PgPool, user_id: Uuid) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(concat!(
        "select coalesce(jsonb_agg(jsonb_build_object('publicCode', x.public_code, 'courseTitle', c.title,
                  'courseSlug', case when c.listed_at is not null then c.slug end, 'expiresOn', x.expires_on,
                  'renewing', x.renewing) order by x.expires_on, x.certificate_id), '[]'::jsonb)
         from (select * from (",
        expiring!(),
        ") y where y.user_id = $1 and y.expires_on <= ",
        today!(),
        " + 90 and y.expires_on > ",
        today!(),
        " - 365 order by y.expires_on, y.certificate_id limit 50) x
         join courses c on c.id = x.course_id"
    ))
    .bind(user_id)
    .fetch_one(pool)
    .await?)
}
