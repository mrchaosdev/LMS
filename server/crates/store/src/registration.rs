//! Đăng ký giữ chỗ: khách gửi, nhân sự xử lý và ghi danh.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, audit, enrollment, jobs};

/// Đã qua kiểm ở `api`. `reference` suy ra từ khóa chống gửi trùng.
pub struct NewRegistration {
    pub reference: String,
    pub course_slug: String,
    pub class_id: Option<Uuid>,
    pub full_name: String,
    pub email: String,
    pub phone: String,
    pub company: Option<String>,
    pub seats: i32,
    pub note: String,
}

/// Đã có đăng ký mang mã này: cùng nội dung thì coi như gửi lại, khác thì `Conflict`.
async fn resent(db: &mut PgConnection, new: &NewRegistration) -> Result<bool, StoreError> {
    let same: Option<bool> = sqlx::query_scalar(
        "select lower(r.email) = lower($2) and c.slug is not distinct from $3
         from registrations r join courses c on c.id = r.course_id where r.reference = $1",
    )
    .bind(&new.reference)
    .bind(&new.email)
    .bind(&new.course_slug)
    .fetch_optional(db)
    .await?;
    match same {
        Some(false) => Err(StoreError::Conflict),
        found => Ok(found.is_some()),
    }
}

/// Ghi đăng ký và xếp thư xác nhận trong cùng transaction.
pub async fn create(pool: &PgPool, new: &NewRegistration) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    if resent(&mut tx, new).await? {
        return Ok(());
    }
    let course: Uuid = sqlx::query_scalar("select id from courses where slug = $1 and listed_at is not null for share")
        .bind(&new.course_slug)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(StoreError::NotFound)?;
    if let Some(class_id) = new.class_id {
        let (started, left, cancelled): (bool, i64, bool) = sqlx::query_as(concat!(
            "select case when cl.kind = 'scheduled' then cl.starts_on <= ",
            today!(),
            " else cl.ends_on < ",
            today!(),
            " end, cl.capacity - ",
            taken_count!("cl.id"),
            ", cl.cancelled_at is not null
             from classes cl join course_versions v on v.id = cl.version_id
             where cl.id = $1 and v.course_id = $2"
        ))
        .bind(class_id)
        .bind(course)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(StoreError::NotFound)?;
        if cancelled {
            return Err(StoreError::ClassCancelled);
        }
        if started {
            return Err(StoreError::Conflict);
        }
        if left < i64::from(new.seats) {
            return Err(StoreError::ClassFull);
        }
    }
    let id: Option<Uuid> = sqlx::query_scalar(
        "insert into registrations (reference, course_id, class_id, full_name, email, phone, company, seats, note)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         on conflict (reference) do nothing returning id",
    )
    .bind(&new.reference)
    .bind(course)
    .bind(new.class_id)
    .bind(&new.full_name)
    .bind(&new.email)
    .bind(&new.phone)
    .bind(&new.company)
    .bind(new.seats)
    .bind(&new.note)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(id) = id else {
        // Lần gửi song song đã ghi trước.
        resent(&mut tx, new).await?;
        return Ok(());
    };
    jobs::enqueue(&mut tx, jobs::REGISTRATION_RECEIVED, json!({ "registration_id": id })).await?;
    tx.commit().await?;
    Ok(())
}

#[derive(sqlx::FromRow)]
pub struct Notice {
    pub email: String,
    pub full_name: String,
    pub reference: String,
    pub course_title: String,
}

pub async fn notice(pool: &PgPool, id: Uuid) -> Result<Option<Notice>, StoreError> {
    Ok(sqlx::query_as(
        "select r.email, r.full_name, r.reference, c.title as course_title
         from registrations r join courses c on c.id = r.course_id where r.id = $1",
    )
    .bind(id)
    .fetch_optional(pool)
    .await?)
}

/// Người xử lý đăng ký. Người khác nhận `NotFound`.
async fn require_desk(db: &mut PgConnection, actor: Uuid) -> Result<(), StoreError> {
    let allowed: bool = sqlx::query_scalar(
        "select exists (select 1 from memberships where user_id = $1 and organization_id is null
                        and role in ('coordinator', 'finance', 'admin'))",
    )
    .bind(actor)
    .fetch_one(db)
    .await?;
    allowed.then_some(()).ok_or(StoreError::NotFound)
}

/// `Registration` của dòng `r`.
macro_rules! registration_json {
    () => {
        concat!(
            "jsonb_build_object('id', r.id, 'reference', r.reference, 'version', r.row_version,
               'courseId', r.course_id, 'courseTitle', (select c.title from courses c where c.id = r.course_id),
               'classId', r.class_id, 'classCode', (select cl.code from classes cl where cl.id = r.class_id),
               'fullName', r.full_name, 'email', r.email, 'phone', r.phone, 'company', r.company,
               'seats', r.seats, 'note', r.note, 'status', r.status, 'staffNote', r.staff_note,
               'handledBy', (select u.full_name from users u where u.id = r.handled_by),
               'orderId', r.order_id, 'orderNumber', (select o.number from orders o where o.id = r.order_id),
               'createdAt', ",
            utc!("r.created_at"),
            ")"
        )
    };
}

async fn one(db: &mut PgConnection, id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!("select ", registration_json!(), " from registrations r where r.id = $1"))
        .bind(id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)
}

pub struct Filter<'a> {
    pub term: &'a str,
    pub status: Option<&'a str>,
    /// `true`: đăng ký của doanh nghiệp.
    pub company: Option<bool>,
}

/// Mới nhất trước.
pub async fn list(pool: &PgPool, actor: Uuid, filter: &Filter<'_>, page: Paging) -> Result<Value, StoreError> {
    require_desk(&mut *pool.acquire().await?, actor).await?;
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select r.id, r.created_at from registrations r
             where ($2::text is null or r.status::text = $2)
               and ($3::bool is null or (r.company is not null) = $3) and ",
            contains_text!("concat_ws(' ', r.full_name, r.email, r.phone, r.company, r.reference)", "$1")
        ),
        "created_at desc, id desc",
        concat!("(select ", registration_json!(), " from registrations r where r.id = f.id)"),
        "$4",
        "$5"
    ))
    .bind(filter.term)
    .bind(filter.status)
    .bind(filter.company)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

#[derive(sqlx::FromRow)]
struct Held {
    version: i32,
    enrolled: bool,
    course_id: Uuid,
    email: String,
    full_name: String,
    company: Option<String>,
}

/// Khóa đăng ký; phiên bản cũ hoặc đã ghi danh thì `Conflict`.
async fn lock(db: &mut PgConnection, id: Uuid, version: i32) -> Result<Held, StoreError> {
    let held: Held = sqlx::query_as(
        "select row_version as version, status = 'enrolled' as enrolled, course_id, email, full_name, company
         from registrations where id = $1 for update",
    )
    .bind(id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)?;
    if held.enrolled || held.version != version {
        return Err(StoreError::Conflict);
    }
    Ok(held)
}

/// Ghi tình trạng liên hệ. `status`: `new`, `contacted`, `declined`.
pub async fn update(
    pool: &PgPool,
    actor: Uuid,
    id: Uuid,
    version: i32,
    status: &str,
    staff_note: &str,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_desk(&mut tx, actor).await?;
    lock(&mut tx, id, version).await?;
    sqlx::query(
        "update registrations set status = $2::registration_status, staff_note = $3, handled_by = $4,
                row_version = row_version + 1, updated_at = now()
         where id = $1",
    )
    .bind(id)
    .bind(status)
    .bind(staff_note)
    .bind(actor)
    .execute(&mut *tx)
    .await?;
    let detail = json!({ "status": status });
    audit::record(&mut tx, Some(actor), None, "registration.updated", "registration", &id.to_string(), detail).await?;
    let view = one(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}

/// Ghi danh người đăng ký cá nhân qua đúng đường ghi danh của lớp: cùng quyền, cùng khóa sĩ số.
/// Thiếu khóa tiên quyết thì `RequirementsMissing`, trừ khi có `waiver`.
pub async fn enroll(
    pool: &PgPool,
    actor: Uuid,
    id: Uuid,
    version: i32,
    class_id: Uuid,
    waiver: Option<&str>,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_desk(&mut tx, actor).await?;
    let held = lock(&mut tx, id, version).await?;
    if held.company.is_some() {
        return Err(StoreError::Conflict);
    }
    let learner = enrollment::NewLearner { email: held.email, full_name: held.full_name };
    let outcome = enrollment::enroll_in(&mut tx, actor, class_id, std::slice::from_ref(&learner), waiver).await?;
    // Kiểm sau quyền trên lớp, để người không phụ trách lớp không dò được lớp thuộc khóa nào.
    let wrong_class = StoreError::Invalid { field: "classId", message: "Lớp không thuộc khóa đã đăng ký." };
    if let Some((_, missing)) = outcome.blocked.into_iter().next() {
        let same_course: bool = sqlx::query_scalar(
            "select exists (select 1 from classes cl join course_versions v on v.id = cl.version_id
                            where cl.id = $1 and v.course_id = $2)",
        )
        .bind(class_id)
        .bind(held.course_id)
        .fetch_one(&mut *tx)
        .await?;
        return Err(if same_course { StoreError::RequirementsMissing(missing) } else { wrong_class });
    }
    let enrollment_id: Uuid = sqlx::query_scalar(
        "select e.id from enrollments e
         join users u on u.id = e.user_id
         join classes cl on cl.id = e.class_id
         join course_versions v on v.id = cl.version_id
         where e.class_id = $1 and lower(u.email) = lower($2) and v.course_id = $3",
    )
    .bind(class_id)
    .bind(&learner.email)
    .bind(held.course_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(wrong_class)?;
    sqlx::query(
        "update registrations set status = 'enrolled', enrollment_id = $2, class_id = $3, handled_by = $4,
                row_version = row_version + 1, updated_at = now()
         where id = $1",
    )
    .bind(id)
    .bind(enrollment_id)
    .bind(class_id)
    .bind(actor)
    .execute(&mut *tx)
    .await?;
    let detail = json!({ "enrollmentId": enrollment_id });
    audit::record(&mut tx, Some(actor), None, "registration.enrolled", "registration", &id.to_string(), detail).await?;
    let view = one(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}
