//! Lớp: phiên bản để mở lớp, danh sách, chi tiết và mở lớp.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use time::{Date, OffsetDateTime};
use uuid::Uuid;

use crate::{Paging, StoreError, audit, staff};

/// `ClassSummary` của lớp `cl` cho người gọi `$1`.
macro_rules! summary {
    () => {
        concat!(
            "jsonb_build_object('id', cl.id, 'code', cl.code, 'title', cl.title, 'kind', cl.kind,
               'accessDays', cl.access_days, 'startsOn', cl.starts_on, 'endsOn', cl.ends_on, 'capacity', cl.capacity,
               'cancelled', cl.cancelled_at is not null, 'versionId', cl.version_id,
               'courseId', (select cv.course_id from course_versions cv where cv.id = cl.version_id),
               'courseTitle', (select co.title from course_versions cv join courses co on co.id = cv.course_id
                               where cv.id = cl.version_id),
               'myRoles', case when ",
            is_admin!(),
            " then '[\"instructor\", \"coordinator\"]'::jsonb
                 else (select coalesce(jsonb_agg(s.role order by s.role), '[]'::jsonb) from class_staff s
                       join memberships m on m.user_id = s.user_id and m.role = s.role and m.organization_id is null
                       where s.class_id = cl.id and s.user_id = $1) end,
               'counts', (select jsonb_build_object('enrolled', count(*),
                            'reserved', ",
            reserved_count!("cl.id"),
            ",
                            'released', count(*) filter (where x.released),
                            'ready', count(*) filter (where not x.released and not x.open),
                            'held', count(*) filter (where not x.released and x.open))
                          from (select exists (select 1 from decisions d where d.enrollment_id = e.id) as released, ",
            has_open_requirement!(),
            " as open from enrollments e where e.class_id = cl.id and e.withdrawn_at is null) x))"
        )
    };
}

/// Phiên bản đã xuất bản, mới nhất trước. Điều phối viên hoặc quản trị.
pub async fn published_versions(pool: &PgPool, actor: Uuid, term: &str, page: Paging) -> Result<Value, StoreError> {
    staff::require_coordinator(&mut *pool.acquire().await?, actor).await?;
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select v.id, v.published_at, c.code, c.title, v.number
             from course_versions v join courses c on c.id = v.course_id
             where v.status = 'published' and ",
            contains_text!("c.code || ' ' || c.title", "$1")
        ),
        "published_at desc, id desc",
        "jsonb_build_object('id', f.id, 'courseCode', f.code, 'courseTitle', f.title, 'number', f.number)",
        "$2",
        "$3"
    ))
    .bind(term)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// `status`: `upcoming`, `running`, `ended`; `kind` theo hợp đồng.
pub struct Filter<'a> {
    pub term: &'a str,
    pub status: Option<&'a str>,
    pub kind: Option<&'a str>,
    pub version_id: Option<Uuid>,
    pub course_id: Option<Uuid>,
}

/// Lớp người gọi phụ trách (quản trị và tài chính: mọi lớp), bắt đầu gần nhất trước.
/// Tài chính chỉ đọc danh sách: `myRoles` rỗng và `detail` vẫn là `NotFound`.
pub async fn list(pool: &PgPool, actor: Uuid, filter: &Filter<'_>, page: Paging) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select cl.id, cl.starts_on from classes cl where (",
            is_staff!("cl.id", ""),
            " or exists (select 1 from memberships f where f.user_id = $1 and f.role = 'finance'
                          and f.organization_id is null))
              and ($7::uuid is null or cl.version_id = $7)
              and ($8::uuid is null or exists (select 1 from course_versions fv
                                               where fv.id = cl.version_id and fv.course_id = $8))
              and ",
            contains_text!(
                "cl.code || ' ' || cl.title || ' ' || (select c.title from course_versions v join courses c on c.id = v.course_id where v.id = cl.version_id)",
                "$2"
            ),
            " and ($3::text is null or cl.kind::text = $3)
              and ($4::text is null or $4 = case when cl.starts_on > ",
            today!(),
            " then 'upcoming' when cl.ends_on < ",
            today!(),
            " then 'ended' else 'running' end)"
        ),
        "starts_on desc, id desc",
        concat!("(select ", summary!(), " from classes cl where cl.id = f.id)"),
        "$5",
        "$6"
    ))
    .bind(actor)
    .bind(filter.term)
    .bind(filter.kind)
    .bind(filter.status)
    .bind(page.limit)
    .bind(page.offset)
    .bind(filter.version_id)
    .bind(filter.course_id)
    .fetch_one(pool)
    .await?)
}

/// `ClassDetail` của một lớp người gọi phụ trách.
pub async fn detail(pool: &PgPool, actor: Uuid, class_id: Uuid) -> Result<Value, StoreError> {
    view(&mut *pool.acquire().await?, actor, class_id, false).await
}

/// `authorized`: người gọi đã kiểm quyền trong cùng transaction.
pub(crate) async fn view(
    db: &mut PgConnection,
    actor: Uuid,
    class_id: Uuid,
    authorized: bool,
) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!(
        "select ",
        summary!(),
        " || jsonb_build_object('version', cl.row_version, 'cancelReason', cl.cancel_reason, 'cancelledAt', ",
        utc!("cl.cancelled_at"),
        ",
             'criteria', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'position', c.position,
                            'label', c.label, 'kind', c.kind, 'required', c.required) order by c.position), '[]'::jsonb)
                          from criteria c where c.version_id = cl.version_id),
             'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'startsAt', ",
        utc!("t.starts_at"),
        ", 'endsAt', ",
        utc!("t.ends_at"),
        ", 'venue', t.venue, 'joinUrl', t.join_url) order by t.starts_at, t.id), '[]'::jsonb)
                          from class_sessions t where t.class_id = cl.id),
             'staff', (select coalesce(jsonb_agg(jsonb_build_object('fullName', u.full_name, 'email', u.email, 'role', s.role)
                            order by s.role, u.full_name, u.id), '[]'::jsonb)
                       from class_staff s join users u on u.id = s.user_id where s.class_id = cl.id))
           from classes cl where cl.id = $2 and ($3 or ",
        is_staff!("cl.id", ""),
        ")"
    ))
    .bind(actor)
    .bind(class_id)
    .bind(authorized)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

pub struct NewSession {
    pub starts_at: OffsetDateTime,
    pub ends_at: OffsetDateTime,
    pub venue: Option<String>,
    pub join_url: Option<String>,
}

pub struct NewClass {
    pub version_id: Uuid,
    pub code: String,
    pub title: String,
    pub self_paced: bool,
    pub access_days: Option<i32>,
    pub capacity: i32,
    pub starts_on: Date,
    pub ends_on: Date,
    pub instructor_emails: Vec<String>,
    pub sessions: Vec<NewSession>,
}

/// Mở lớp; điều phối viên tạo thì thành điều phối viên của lớp. Mã lớp đã dùng trả `Conflict`.
pub async fn create(pool: &PgPool, actor: Uuid, class: &NewClass) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    staff::require_coordinator(&mut tx, actor).await?;
    let attendance: bool = sqlx::query_scalar(
        "select exists (select 1 from criteria c where c.version_id = v.id and c.kind = 'attendance')
         from course_versions v where v.id = $1 and v.status = 'published' for share of v",
    )
    .bind(class.version_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    if class.self_paced && attendance {
        return Err(StoreError::Invalid { field: "kind", message: "Khóa có điều kiện chuyên cần, không mở lớp tự học được." });
    }
    let instructors: Vec<(String, Uuid)> = sqlx::query_as(
        "select lower(u.email), u.id from users u
         where lower(u.email) in (select lower(x) from unnest($1::text[]) x) and u.disabled_at is null
           and exists (select 1 from memberships m
                       where m.user_id = u.id and m.role = 'instructor' and m.organization_id is null)",
    )
    .bind(&class.instructor_emails)
    .fetch_all(&mut *tx)
    .await?;
    if !class.instructor_emails.iter().all(|e| instructors.iter().any(|(found, _)| *found == e.to_lowercase())) {
        return Err(StoreError::Invalid { field: "instructorEmails", message: "Có email không phải giảng viên." });
    }
    let id: Uuid = sqlx::query_scalar(
        "insert into classes (version_id, code, title, kind, access_days, capacity, starts_on, ends_on)
         values ($1, $2, $3, $4::class_kind, $5, $6, $7, $8)
         on conflict (code) do nothing returning id",
    )
    .bind(class.version_id)
    .bind(&class.code)
    .bind(&class.title)
    .bind(if class.self_paced { "self_paced" } else { "scheduled" })
    .bind(class.access_days)
    .bind(class.capacity)
    .bind(class.starts_on)
    .bind(class.ends_on)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::Conflict)?;
    let instructor_ids: Vec<Uuid> = instructors.into_iter().map(|(_, id)| id).collect();
    sqlx::query(
        "insert into class_staff (class_id, user_id, role)
         select $1::uuid, $2::uuid, 'coordinator'::role_kind
         where exists (select 1 from memberships
                       where user_id = $2 and role = 'coordinator' and organization_id is null)
         union all select $1::uuid, i, 'instructor'::role_kind from unnest($3::uuid[]) i",
    )
    .bind(id)
    .bind(actor)
    .bind(instructor_ids)
    .execute(&mut *tx)
    .await?;
    for session in &class.sessions {
        sqlx::query(
            "insert into class_sessions (class_id, starts_at, ends_at, venue, join_url) values ($1, $2, $3, $4, $5)",
        )
        .bind(id)
        .bind(session.starts_at)
        .bind(session.ends_at)
        .bind(&session.venue)
        .bind(&session.join_url)
        .execute(&mut *tx)
        .await?;
    }
    let detail = json!({ "versionId": class.version_id });
    audit::record(&mut tx, Some(actor), None, "class.created", "class", &id.to_string(), detail).await?;
    let view = view(&mut tx, actor, id, false).await?;
    tx.commit().await?;
    Ok(view)
}
