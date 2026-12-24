//! Đơn đào tạo. Quyền nằm trong SQL: đại diện chỉ thấy đơn của tổ chức mình, chỉ tài chính và quản trị tạo, sửa.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use time::Date;
use uuid::Uuid;

use crate::{Paging, StoreError, audit, idempotency, organization::require_back_office};

/// Mọi `Order` cho người gọi `$1`; thêm điều kiện bằng `and ...`.
macro_rules! order_from {
    () => {
        concat!(
            " from orders o join organizations g on g.id = o.organization_id join classes cl on cl.id = o.class_id
              where ",
            sees_organization!("o.organization_id")
        )
    };
}

macro_rules! order_json {
    () => {
        concat!(
            "jsonb_build_object('id', o.id, 'number', o.number, 'organizationId', o.organization_id,
               'organizationName', g.name, 'classId', cl.id, 'classCode', cl.code, 'classTitle', cl.title,
               'unitPriceVnd', o.unit_price_vnd, 'startsOn', cl.starts_on, 'endsOn', cl.ends_on,
               'status', o.status, 'seatsTotal', o.seats_total, 'expiresOn', o.expires_on,
               'open', o.status in ('confirmed', 'paid') and o.expires_on >= ",
            today!(),
            " and g.deactivated_at is null and cl.cancelled_at is null,
               'seats', (select jsonb_build_object(
                    'unassigned', count(*) filter (where s.state = 'unassigned'),
                    'invited', count(*) filter (where s.state = 'invited'),
                    'learning', count(*) filter (where s.state = 'learning'),
                    'completed', count(*) filter (where s.state = 'completed'))
                  from seats s where s.order_id = o.id),
               'createdAt', ",
            utc!("o.created_at"),
            ")"
        )
    };
}

async fn one(db: &mut PgConnection, actor: Uuid, id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!("select ", order_json!(), order_from!(), " and o.id = $2"))
        .bind(actor)
        .bind(id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)
}

pub async fn get(pool: &PgPool, actor: Uuid, id: Uuid) -> Result<Value, StoreError> {
    one(&mut *pool.acquire().await?, actor, id).await
}

pub struct Filter<'a> {
    pub term: &'a str,
    pub status: Option<&'a str>,
    pub organization_id: Option<Uuid>,
}

/// Mới nhất trước.
pub async fn list(pool: &PgPool, actor: Uuid, filter: &Filter<'_>, page: Paging) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select o.id, o.created_at",
            order_from!(),
            " and ($3::text is null or o.status::text = $3) and ($4::uuid is null or o.organization_id = $4) and ",
            contains_text!("concat_ws(' ', o.number, g.name, cl.title)", "$2")
        ),
        "created_at desc, id desc",
        concat!(
            "(select ", order_json!(),
            " from orders o join organizations g on g.id = o.organization_id
               join classes cl on cl.id = o.class_id where o.id = f.id)"
        ),
        "$5",
        "$6"
    ))
    .bind(actor)
    .bind(filter.term)
    .bind(filter.status)
    .bind(filter.organization_id)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// Đã qua kiểm khoảng giá trị ở `api`.
pub struct NewOrder {
    pub organization_id: Uuid,
    pub class_id: Uuid,
    pub seats_total: i32,
    pub unit_price_vnd: i64,
    pub expires_on: Date,
    pub registration_id: Option<Uuid>,
}

const PAST: StoreError = StoreError::Invalid { field: "expiresOn", message: "Hạn đơn không được ở quá khứ." };

async fn require_future(db: &mut PgConnection, day: Date) -> Result<(), StoreError> {
    let ok: bool = sqlx::query_scalar(concat!("select $1 >= ", today!())).bind(day).fetch_one(db).await?;
    ok.then_some(()).ok_or(PAST)
}

/// Khóa đăng ký của công ty cùng khóa học, chưa có đơn.
async fn claim_registration(db: &mut PgConnection, id: Uuid, class_id: Uuid) -> Result<(), StoreError> {
    let (company, ordered, same_course): (bool, bool, bool) = sqlx::query_as(
        "select r.company is not null, r.order_id is not null,
                exists (select 1 from classes cl join course_versions v on v.id = cl.version_id
                        where cl.id = $2 and v.course_id = r.course_id)
         from registrations r where r.id = $1 for update",
    )
    .bind(id)
    .bind(class_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)?;
    if ordered {
        return Err(StoreError::Conflict);
    }
    if !company || !same_course {
        let message = "Phải là đăng ký của công ty cùng khóa học.";
        return Err(StoreError::Invalid { field: "registrationId", message });
    }
    Ok(())
}

/// Khóa lớp và kiểm còn đủ `extra` chỗ.
async fn require_room(db: &mut PgConnection, class_id: Uuid, extra: i64) -> Result<(), StoreError> {
    let (capacity, cancelled): (i32, bool) =
        sqlx::query_as("select capacity, cancelled_at is not null from classes where id = $1 for no key update")
            .bind(class_id)
            .fetch_optional(&mut *db)
            .await?
            .ok_or(StoreError::NotFound)?;
    if cancelled {
        return Err(StoreError::ClassCancelled);
    }
    let taken: i64 = sqlx::query_scalar(concat!("select ", taken_count!("$1"))).bind(class_id).fetch_one(db).await?;
    if taken + extra > i64::from(capacity) {
        return Err(StoreError::ClassFull);
    }
    Ok(())
}

/// Mã `DT-<năm>-<5 số>`, lấy lần lượt dưới một khóa chung.
async fn next_number(db: &mut PgConnection) -> Result<String, StoreError> {
    sqlx::query("select pg_advisory_xact_lock(hashtextextended('lms.order_number', 0))").execute(&mut *db).await?;
    let (year, next): (String, i32) = sqlx::query_as(concat!(
        "select y, coalesce((select max(substring(number from 9)::int) from orders
                             where number ~ ('^DT-' || y || '-[0-9]{5,9}$')), 0) + 1
         from (select to_char(",
        today!(),
        ", 'YYYY') as y) t"
    ))
    .fetch_one(db)
    .await?;
    Ok(format!("DT-{year}-{next:05}"))
}

/// Đơn mới ở `quoted`; database sinh đủ chỗ.
pub async fn create(
    pool: &PgPool,
    actor: Uuid,
    new: &NewOrder,
    request: idempotency::Request,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_back_office(&mut tx, actor).await?;
    if let Some(done) = idempotency::replay(&mut tx, actor, request).await? {
        return Ok(done);
    }
    require_future(&mut tx, new.expires_on).await?;
    let active: bool =
        sqlx::query_scalar("select deactivated_at is null from organizations where id = $1 for share")
            .bind(new.organization_id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or(StoreError::NotFound)?;
    if !active {
        return Err(StoreError::OrderClosed);
    }
    if let Some(registration) = new.registration_id {
        claim_registration(&mut tx, registration, new.class_id).await?;
    }
    require_room(&mut tx, new.class_id, i64::from(new.seats_total)).await?;
    let number = next_number(&mut tx).await?;
    let id: Uuid = sqlx::query_scalar(
        "insert into orders (number, organization_id, buyer_id, class_id, seats_total, unit_price_vnd, expires_on)
         values ($1, $2, $3, $4, $5, $6, $7) returning id",
    )
    .bind(number)
    .bind(new.organization_id)
    .bind(actor)
    .bind(new.class_id)
    .bind(new.seats_total)
    .bind(new.unit_price_vnd)
    .bind(new.expires_on)
    .fetch_one(&mut *tx)
    .await?;
    if let Some(registration) = new.registration_id {
        sqlx::query(
            "update registrations set order_id = $2, handled_by = $3, row_version = row_version + 1, updated_at = now()
             where id = $1",
        )
        .bind(registration)
        .bind(id)
        .bind(actor)
        .execute(&mut *tx)
        .await?;
    }
    let detail = json!({ "seats": new.seats_total, "unitPriceVnd": new.unit_price_vnd });
    let organization = Some(new.organization_id);
    audit::record(&mut tx, Some(actor), organization, "order.created", "order", &id.to_string(), detail).await?;
    let view = one(&mut tx, actor, id).await?;
    idempotency::save(&mut tx, actor, request, 201, &view).await?;
    tx.commit().await?;
    Ok(view)
}

/// Đơn đã khóa `for update`, cùng những gì quyết định nó còn gán được không.
#[derive(sqlx::FromRow)]
pub(crate) struct Locked {
    pub organization_id: Uuid,
    pub class_id: Uuid,
    pub status: String,
    pub expired: bool,
    active: bool,
    cancelled: bool,
}

impl Locked {
    pub(crate) fn require_open(&self) -> Result<(), StoreError> {
        if self.cancelled {
            return Err(StoreError::ClassCancelled);
        }
        if !matches!(self.status.as_str(), "confirmed" | "paid") || self.expired || !self.active {
            return Err(StoreError::OrderClosed);
        }
        Ok(())
    }
}

/// Khóa đơn người gọi thấy được; không thấy thì `NotFound`.
pub(crate) async fn lock(db: &mut PgConnection, actor: Uuid, id: Uuid) -> Result<Locked, StoreError> {
    // Khóa rồi mới đọc ở câu lệnh sau: trạng thái lớp và tổ chức phải là bản sau khi chờ khóa.
    sqlx::query(concat!("select o.id", order_from!(), " and o.id = $2 for update of o"))
        .bind(actor)
        .bind(id)
        .execute(&mut *db)
        .await?;
    sqlx::query_as(concat!(
        "select o.organization_id, o.class_id, o.status::text as status, o.expires_on < ",
        today!(),
        " as expired, g.deactivated_at is null as active, cl.cancelled_at is not null as cancelled",
        order_from!(),
        " and o.id = $2"
    ))
    .bind(actor)
    .bind(id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

/// Đổi hạn đơn. Đơn quá hạn được mở lại thì các chỗ chưa học phải còn trong sĩ số.
pub async fn update(pool: &PgPool, actor: Uuid, id: Uuid, expires_on: Date, reason: &str) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_back_office(&mut tx, actor).await?;
    let held = lock(&mut tx, actor, id).await?;
    if matches!(held.status.as_str(), "cancelled" | "refunded") {
        return Err(StoreError::OrderClosed);
    }
    require_future(&mut tx, expires_on).await?;
    if held.expired {
        let free: i64 = sqlx::query_scalar(
            "select count(*) from seats s where s.order_id = $1 and not exists
               (select 1 from enrollments e where e.id = s.enrollment_id and e.withdrawn_at is null)",
        )
        .bind(id)
        .fetch_one(&mut *tx)
        .await?;
        require_room(&mut tx, held.class_id, free).await?;
    }
    sqlx::query("update orders set expires_on = $2 where id = $1").bind(id).bind(expires_on).execute(&mut *tx).await?;
    // Thư mời không sống lâu hơn đơn.
    sqlx::query(
        "update invitations set expires_at = least(expires_at, ($2::date + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
         where accepted_at is null and revoked_at is null and seat_id in (select id from seats where order_id = $1)",
    )
    .bind(id)
    .bind(expires_on)
    .execute(&mut *tx)
    .await?;
    let detail = json!({ "expiresOn": expires_on.to_string(), "reason": reason });
    let organization = Some(held.organization_id);
    audit::record(&mut tx, Some(actor), organization, "order.updated", "order", &id.to_string(), detail).await?;
    let view = one(&mut tx, actor, id).await?;
    tx.commit().await?;
    Ok(view)
}

/// `status`: `confirmed`, `cancelled`. Đã ở trạng thái đó thì trả đơn, không làm gì.
pub async fn set_status(pool: &PgPool, actor: Uuid, id: Uuid, status: &str, reason: &str) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_back_office(&mut tx, actor).await?;
    let held = lock(&mut tx, actor, id).await?;
    if held.status != status {
        match (held.status.as_str(), status) {
            ("cancelled" | "refunded", _) => return Err(StoreError::OrderClosed),
            ("quoted", "confirmed") => {}
            (_, "cancelled") => {
                let started: bool = sqlx::query_scalar(
                    "select exists (select 1 from seats s join enrollments e on e.id = s.enrollment_id
                                    join classes c on c.id = e.class_id
                                    where s.order_id = $1 and s.state in ('learning', 'completed')
                                      and e.withdrawn_at is null and c.cancelled_at is null)",
                )
                .bind(id)
                .fetch_one(&mut *tx)
                .await?;
                if started {
                    return Err(StoreError::SeatInUse);
                }
                sqlx::query(
                    "update invitations set revoked_at = now() where accepted_at is null and revoked_at is null
                       and seat_id in (select id from seats where order_id = $1)",
                )
                .bind(id)
                .execute(&mut *tx)
                .await?;
            }
            _ => return Err(StoreError::Conflict),
        }
        sqlx::query("update orders set status = $2::order_status where id = $1")
            .bind(id)
            .bind(status)
            .execute(&mut *tx)
            .await?;
        let detail = json!({ "status": status, "reason": reason });
        let organization = Some(held.organization_id);
        audit::record(&mut tx, Some(actor), organization, "order.status", "order", &id.to_string(), detail).await?;
    }
    let view = one(&mut tx, actor, id).await?;
    tx.commit().await?;
    Ok(view)
}

#[derive(sqlx::FromRow)]
pub struct ReportRow {
    pub position: i32,
    pub full_name: Option<String>,
    pub email: Option<String>,
    pub state: String,
    pub passed: Option<bool>,
    pub certificate_code: Option<String>,
}

/// Số đơn và mọi chỗ theo thứ tự. Không có điểm thi; kết quả chỉ khi đã công bố.
pub async fn report(pool: &PgPool, actor: Uuid, id: Uuid) -> Result<(String, Vec<ReportRow>), StoreError> {
    let number: String = sqlx::query_scalar(concat!("select o.number", order_from!(), " and o.id = $2"))
        .bind(actor)
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(StoreError::NotFound)?;
    let rows = sqlx::query_as(concat!(
        "select s.position, s.assignee_name as full_name, s.assignee_email as email, s.state::text as state,
                (select d.passed from decisions d where d.enrollment_id = e.id) as passed, ",
        certificate_code!(),
        " as certificate_code
         from seats s
         join orders o on o.id = s.order_id
         left join enrollments e on e.id = s.enrollment_id
         where o.id = $2 and ",
        sees_organization!("o.organization_id"),
        " order by s.position"
    ))
    .bind(actor)
    .bind(id)
    .fetch_all(pool)
    .await?;
    Ok((number, rows))
}
