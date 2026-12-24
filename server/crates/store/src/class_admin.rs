//! Sửa và hủy lớp, thêm, đổi, hủy buổi. Điều phối viên của lớp hoặc quản trị; thư báo xếp cùng transaction.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use time::Date;
use uuid::Uuid;

use crate::{
    StoreError, account, audit, class, evidence, jobs,
    staff::{self, Role},
};

const MAX_SESSIONS: i64 = 60;

#[derive(sqlx::FromRow)]
struct Held {
    version: i32,
    cancelled: bool,
    self_paced: bool,
}

/// Khóa lớp. Người không điều phối lớp nhận `NotFound`, lớp đã hủy nhận `ClassCancelled`.
async fn lock(db: &mut PgConnection, actor: Uuid, class_id: Uuid) -> Result<Held, StoreError> {
    staff::require(&mut *db, actor, class_id, Role::Coordinator).await?;
    let held: Held = sqlx::query_as(
        "select row_version as version, cancelled_at is not null as cancelled, kind = 'self_paced' as self_paced
         from classes where id = $1 for no key update",
    )
    .bind(class_id)
    .fetch_one(db)
    .await?;
    if held.cancelled {
        return Err(StoreError::ClassCancelled);
    }
    Ok(held)
}

pub struct Update {
    pub version: i32,
    pub title: String,
    pub capacity: i32,
    pub starts_on: Date,
    pub ends_on: Date,
    /// Đã chuẩn hóa chữ thường, không trùng.
    pub instructor_emails: Vec<String>,
    pub coordinator_emails: Vec<String>,
}

/// Mọi email phải là tài khoản đang hoạt động có vai trò nội bộ `role`.
async fn staff_ids(
    db: &mut PgConnection,
    emails: &[String],
    role: &str,
    invalid: StoreError,
) -> Result<Vec<Uuid>, StoreError> {
    let found: Vec<Uuid> = sqlx::query_scalar(
        "select u.id from users u
         where lower(u.email) in (select lower(x) from unnest($1::text[]) x) and u.disabled_at is null
           and exists (select 1 from memberships m
                       where m.user_id = u.id and m.role::text = $2 and m.organization_id is null)",
    )
    .bind(emails)
    .bind(role)
    .fetch_all(db)
    .await?;
    if found.len() != emails.len() {
        return Err(invalid);
    }
    Ok(found)
}

pub async fn update(pool: &PgPool, actor: Uuid, class_id: Uuid, new: &Update) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let held = lock(&mut tx, actor, class_id).await?;
    if new.coordinator_emails.is_empty() && !account::admin(&mut tx, actor).await? {
        let message = "Lớp cần ít nhất một điều phối viên.";
        return Err(StoreError::Invalid { field: "coordinatorEmails", message });
    }
    if held.version != new.version {
        return Err(StoreError::Conflict);
    }
    let taken: i64 = sqlx::query_scalar(concat!("select ", taken_count!("$1")))
        .bind(class_id)
        .fetch_one(&mut *tx)
        .await?;
    if i64::from(new.capacity) < taken {
        let message = "Sĩ số không được dưới số người đang học cộng số chỗ doanh nghiệp đang giữ.";
        return Err(StoreError::Invalid { field: "capacity", message });
    }
    let invalid = StoreError::Invalid { field: "instructorEmails", message: "Có email không phải giảng viên." };
    let instructors = staff_ids(&mut tx, &new.instructor_emails, "instructor", invalid).await?;
    let invalid = StoreError::Invalid { field: "coordinatorEmails", message: "Có email không phải điều phối viên." };
    let coordinators = staff_ids(&mut tx, &new.coordinator_emails, "coordinator", invalid).await?;
    sqlx::query(
        "update classes set title = $2, capacity = $3, starts_on = $4, ends_on = $5, row_version = row_version + 1
         where id = $1",
    )
    .bind(class_id)
    .bind(&new.title)
    .bind(new.capacity)
    .bind(new.starts_on)
    .bind(new.ends_on)
    .execute(&mut *tx)
    .await?;
    sqlx::query("delete from class_staff where class_id = $1").bind(class_id).execute(&mut *tx).await?;
    sqlx::query(
        "insert into class_staff (class_id, user_id, role)
         select $1::uuid, c, 'coordinator'::role_kind from unnest($2::uuid[]) c
         union all select $1::uuid, i, 'instructor'::role_kind from unnest($3::uuid[]) i",
    )
    .bind(class_id)
    .bind(&coordinators)
    .bind(&instructors)
    .execute(&mut *tx)
    .await?;
    let detail = json!({ "capacity": new.capacity, "coordinators": coordinators, "instructors": instructors });
    audit::record(&mut tx, Some(actor), None, "class.updated", "class", &class_id.to_string(), detail).await?;
    // Đã kiểm quyền ở trên: người tự rút mình khỏi lớp vẫn nhận kết quả của lần sửa này.
    let view = class::view(&mut tx, actor, class_id, true).await?;
    tx.commit().await?;
    Ok(view)
}

/// Người còn học: chưa rút, chưa công bố. Mỗi người một thư cho một sự kiện.
async fn notify(db: &mut PgConnection, class_id: Uuid, event: Value) -> Result<(), StoreError> {
    sqlx::query(
        "insert into jobs (kind, payload)
         select $2, $3::jsonb || jsonb_build_object('enrollment_id', e.id) from enrollments e
         where e.class_id = $1 and e.withdrawn_at is null
           and not exists (select 1 from decisions d where d.enrollment_id = e.id)",
    )
    .bind(class_id)
    .bind(jobs::CLASS_NOTICE)
    .bind(event)
    .execute(db)
    .await?;
    Ok(())
}

/// Nội dung sự kiện của một buổi, giờ Việt Nam.
async fn session_event(db: &mut PgConnection, session_id: Uuid, event: &str) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(
        "select jsonb_build_object('event', $2::text, 'venue', venue,
           'startsAt', to_char(starts_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY'),
           'endsAt', to_char(ends_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY'))
         from class_sessions where id = $1",
    )
    .bind(session_id)
    .bind(event)
    .fetch_one(db)
    .await?)
}

async fn session_view(db: &mut PgConnection, session_id: Uuid) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(concat!(
        "select jsonb_build_object('id', t.id, 'startsAt', ",
        utc!("t.starts_at"),
        ", 'endsAt', ",
        utc!("t.ends_at"),
        ", 'venue', t.venue, 'joinUrl', t.join_url) from class_sessions t where t.id = $1"
    ))
    .bind(session_id)
    .fetch_one(db)
    .await?)
}

/// Số buổi đổi thì tỷ lệ chuyên cần của cả lớp đổi theo.
async fn recount(db: &mut PgConnection, class_id: Uuid) -> Result<(), StoreError> {
    let active: Vec<Uuid> = sqlx::query_scalar(
        "select id from enrollments where class_id = $1 and withdrawn_at is null order by id for no key update",
    )
    .bind(class_id)
    .fetch_all(&mut *db)
    .await?;
    evidence::from_attendance(db, &active, false).await
}

async fn audit_session(
    db: &mut PgConnection,
    actor: Uuid,
    action: &str,
    class_id: Uuid,
    session_id: Uuid,
) -> Result<(), StoreError> {
    let detail = json!({ "classId": class_id });
    audit::record(db, Some(actor), None, action, "class_session", &session_id.to_string(), detail).await
}

pub async fn add_session(
    pool: &PgPool,
    actor: Uuid,
    class_id: Uuid,
    session: &class::NewSession,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    if lock(&mut tx, actor, class_id).await?.self_paced {
        return Err(StoreError::Conflict);
    }
    let count: i64 = sqlx::query_scalar("select count(*) from class_sessions where class_id = $1")
        .bind(class_id)
        .fetch_one(&mut *tx)
        .await?;
    if count >= MAX_SESSIONS {
        return Err(StoreError::Invalid { field: "sessions", message: "Lớp tối đa 60 buổi." });
    }
    let id: Uuid = sqlx::query_scalar(
        "insert into class_sessions (class_id, starts_at, ends_at, venue, join_url)
         values ($1, $2, $3, $4, $5) returning id",
    )
    .bind(class_id)
    .bind(session.starts_at)
    .bind(session.ends_at)
    .bind(&session.venue)
    .bind(&session.join_url)
    .fetch_one(&mut *tx)
    .await?;
    recount(&mut tx, class_id).await?;
    let event = session_event(&mut tx, id, "session_added").await?;
    notify(&mut tx, class_id, event).await?;
    audit_session(&mut tx, actor, "session.added", class_id, id).await?;
    let view = session_view(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}

async fn has_attendance(db: &mut PgConnection, session_id: Uuid) -> Result<bool, StoreError> {
    Ok(sqlx::query_scalar("select exists (select 1 from attendance where session_id = $1)")
        .bind(session_id)
        .fetch_one(db)
        .await?)
}

/// Đã điểm danh thì không đổi giờ. Chỉ giờ hoặc nơi đổi mới gửi thư.
pub async fn update_session(
    pool: &PgPool,
    actor: Uuid,
    class_id: Uuid,
    session_id: Uuid,
    new: &class::NewSession,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    lock(&mut tx, actor, class_id).await?;
    let (same_time, same_venue, same_url): (bool, bool, bool) = sqlx::query_as(
        "select starts_at = $3 and ends_at = $4, venue is not distinct from $5, join_url is not distinct from $6
         from class_sessions where id = $1 and class_id = $2",
    )
    .bind(session_id)
    .bind(class_id)
    .bind(new.starts_at)
    .bind(new.ends_at)
    .bind(&new.venue)
    .bind(&new.join_url)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    if !same_time && has_attendance(&mut tx, session_id).await? {
        return Err(StoreError::Conflict);
    }
    if !(same_time && same_venue && same_url) {
        sqlx::query("update class_sessions set starts_at = $2, ends_at = $3, venue = $4, join_url = $5 where id = $1")
            .bind(session_id)
            .bind(new.starts_at)
            .bind(new.ends_at)
            .bind(&new.venue)
            .bind(&new.join_url)
            .execute(&mut *tx)
            .await?;
        if !(same_time && same_venue) {
            let event = session_event(&mut tx, session_id, "session_changed").await?;
            notify(&mut tx, class_id, event).await?;
        }
        audit_session(&mut tx, actor, "session.updated", class_id, session_id).await?;
    }
    let view = session_view(&mut tx, session_id).await?;
    tx.commit().await?;
    Ok(view)
}

/// Buổi đã điểm danh thì không hủy.
pub async fn cancel_session(pool: &PgPool, actor: Uuid, class_id: Uuid, session_id: Uuid) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    lock(&mut tx, actor, class_id).await?;
    sqlx::query_scalar::<_, Uuid>("select id from class_sessions where id = $1 and class_id = $2")
        .bind(session_id)
        .bind(class_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(StoreError::NotFound)?;
    if has_attendance(&mut tx, session_id).await? {
        return Err(StoreError::Conflict);
    }
    let event = session_event(&mut tx, session_id, "session_cancelled").await?;
    sqlx::query("delete from class_sessions where id = $1").bind(session_id).execute(&mut *tx).await?;
    recount(&mut tx, class_id).await?;
    notify(&mut tx, class_id, event).await?;
    audit_session(&mut tx, actor, "session.cancelled", class_id, session_id).await?;
    tx.commit().await?;
    Ok(())
}

/// Chỗ quay về chưa giao khi lớp `$1` hủy: người đang ở lớp này, hoặc được mời vào đơn của lớp này.
macro_rules! seats_of_cancelled {
    () => {
        "s.state <> 'unassigned' and (s.enrollment_id in (select id from enrollments where class_id = $1)
           or (s.enrollment_id is null and s.order_id in (select id from orders where class_id = $1)))"
    };
}

/// Đã công bố ai thì `Conflict`. Thư mời hết hiệu lực, chỗ doanh nghiệp được trả lại, học viên được báo.
pub async fn cancel(pool: &PgPool, actor: Uuid, class_id: Uuid, reason: &str) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    // Khóa đơn trước lớp, cùng thứ tự với gán chỗ và nhận thư mời.
    sqlx::query(
        "select id from orders where class_id = $1 or id in (
           select s.order_id from seats s join enrollments e on e.id = s.enrollment_id where e.class_id = $1)
         order by id for update",
    )
    .bind(class_id)
    .execute(&mut *tx)
    .await?;
    lock(&mut tx, actor, class_id).await?;
    let released: bool = sqlx::query_scalar(
        "select exists (select 1 from decisions d join enrollments e on e.id = d.enrollment_id where e.class_id = $1)",
    )
    .bind(class_id)
    .fetch_one(&mut *tx)
    .await?;
    if released {
        return Err(StoreError::Conflict);
    }
    // Hủy lớp trước: trigger `seats_guard` chỉ trả chỗ đang học của lớp đã hủy.
    sqlx::query(
        "update classes set cancelled_at = now(), cancel_reason = $2, row_version = row_version + 1 where id = $1",
    )
    .bind(class_id)
    .bind(reason)
    .execute(&mut *tx)
    .await?;
    sqlx::query(concat!(
        "update invitations set revoked_at = now() where accepted_at is null and revoked_at is null
           and seat_id in (select s.id from seats s where ",
        seats_of_cancelled!(),
        ")"
    ))
    .bind(class_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query(concat!(
        "update seats s set state = 'unassigned', assignee_email = null, assignee_name = null, enrollment_id = null,
                updated_at = now() where ",
        seats_of_cancelled!()
    ))
    .bind(class_id)
    .execute(&mut *tx)
    .await?;
    notify(&mut tx, class_id, json!({ "event": "class_cancelled" })).await?;
    let detail = json!({ "reason": reason });
    audit::record(&mut tx, Some(actor), None, "class.cancelled", "class", &class_id.to_string(), detail).await?;
    let view = class::view(&mut tx, actor, class_id, true).await?;
    tx.commit().await?;
    Ok(view)
}

#[derive(sqlx::FromRow)]
pub struct Notice {
    pub email: String,
    pub full_name: String,
    pub class_title: String,
}

/// Người nhận thư báo lớp; `None` khi tài khoản đã khóa.
pub async fn notice(pool: &PgPool, enrollment_id: Uuid) -> Result<Option<Notice>, StoreError> {
    Ok(sqlx::query_as(
        "select u.email, u.full_name, cl.title as class_title from enrollments e
         join users u on u.id = e.user_id join classes cl on cl.id = e.class_id
         where e.id = $1 and u.disabled_at is null",
    )
    .bind(enrollment_id)
    .fetch_optional(pool)
    .await?)
}
