//! Danh sách chờ của lớp. Mọi thao tác chỉ dành cho điều phối viên của lớp và quản trị.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{
    Paging, StoreError, audit, enrollment,
    staff::{self, Role},
};

/// `WaitlistEntry` của dòng `f` có đủ `position`.
macro_rules! entry_json {
    () => {
        concat!(
            "jsonb_build_object('id', f.id, 'position', f.position, 'fullName', f.full_name, 'email', f.email,
               'registrationId', f.registration_id, 'createdAt', ",
            utc!("f.created_at"),
            ")"
        )
    };
}

/// Người đang chờ của lớp `$1`, kèm vị trí.
macro_rules! waiting {
    () => {
        "select w.id, w.full_name, w.email, w.registration_id, w.created_at,
                row_number() over (order by w.created_at, w.id) as position
         from waitlist w where w.class_id = $1 and w.state = 'waiting'"
    };
}

/// Đến trước đứng trước, kèm số chỗ còn trống.
pub async fn list(pool: &PgPool, actor: Uuid, class_id: Uuid, page: Paging) -> Result<Value, StoreError> {
    staff::require(&mut *pool.acquire().await?, actor, class_id, Role::Coordinator).await?;
    let mut listing: Value = sqlx::query_scalar(listing!(waiting!(), "position, id", entry_json!(), "$2", "$3"))
        .bind(class_id)
        .bind(page.limit)
        .bind(page.offset)
        .fetch_one(pool)
        .await?;
    let free: i64 = sqlx::query_scalar(concat!(
        "select greatest(cl.capacity - ",
        taken_count!("cl.id"),
        ", 0) from classes cl where cl.id = $1"
    ))
    .bind(class_id)
    .fetch_one(pool)
    .await?;
    listing["free"] = free.into();
    Ok(listing)
}

pub enum Source<'a> {
    Person { email: &'a str, full_name: &'a str },
    Registration(Uuid),
}

pub struct Added {
    pub entry: Value,
    /// `false`: đã đứng chờ từ trước.
    pub created: bool,
}

async fn one(db: &mut PgConnection, class_id: Uuid, id: Uuid) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(concat!("select ", entry_json!(), " from (", waiting!(), ") f where f.id = $2"))
        .bind(class_id)
        .bind(id)
        .fetch_one(db)
        .await?)
}

/// Tên và email của đăng ký cá nhân chưa ghi danh, đúng khóa của lớp.
async fn registrant(db: &mut PgConnection, class_id: Uuid, id: Uuid) -> Result<(String, String), StoreError> {
    let (email, full_name, open, same): (String, String, bool, bool) = sqlx::query_as(
        "select r.email, r.full_name, r.status <> 'enrolled' and r.company is null,
                r.course_id = (select v.course_id from classes cl join course_versions v on v.id = cl.version_id
                               where cl.id = $2)
         from registrations r where r.id = $1 for share of r",
    )
    .bind(id)
    .bind(class_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::Invalid { field: "registrationId", message: "Không có đăng ký này." })?;
    if !same {
        return Err(StoreError::Invalid { field: "registrationId", message: "Đăng ký thuộc khóa khác." });
    }
    if !open {
        return Err(StoreError::Conflict);
    }
    Ok((email, full_name))
}

pub async fn add(pool: &PgPool, actor: Uuid, class_id: Uuid, source: Source<'_>) -> Result<Added, StoreError> {
    let mut tx = pool.begin().await?;
    staff::require(&mut tx, actor, class_id, Role::Coordinator).await?;
    // Khóa lớp: hai lần thêm cùng lúc không tạo hai chỗ chờ.
    let (cancelled, ended): (bool, bool) = sqlx::query_as(concat!(
        "select cancelled_at is not null, ends_on < ",
        today!(),
        " from classes where id = $1 for no key update"
    ))
    .bind(class_id)
    .fetch_one(&mut *tx)
    .await?;
    if cancelled {
        return Err(StoreError::ClassCancelled);
    }
    if ended {
        return Err(StoreError::Conflict);
    }
    let (email, full_name, registration) = match source {
        Source::Person { email, full_name } => (email.to_owned(), full_name.to_owned(), None),
        Source::Registration(id) => {
            let (email, full_name) = registrant(&mut tx, class_id, id).await?;
            (email, full_name, Some(id))
        }
    };
    let (waiting, enrolled): (Option<Uuid>, bool) = sqlx::query_as(
        "select (select w.id from waitlist w where w.class_id = $1 and lower(w.email) = lower($2) and w.state = 'waiting'),
                exists (select 1 from enrollments e join users u on u.id = e.user_id
                        where e.class_id = $1 and lower(u.email) = lower($2) and e.withdrawn_at is null)",
    )
    .bind(class_id)
    .bind(&email)
    .fetch_one(&mut *tx)
    .await?;
    if let Some(id) = waiting {
        let entry = one(&mut tx, class_id, id).await?;
        return Ok(Added { entry, created: false });
    }
    if enrolled {
        return Err(StoreError::Conflict);
    }
    // Đăng ký từng bị bỏ khỏi danh sách được xếp lại vào cuối hàng; đang chờ ở lớp khác thì xung đột.
    let id: Uuid = sqlx::query_scalar(
        "insert into waitlist (class_id, email, full_name, registration_id, added_by) values ($1, $2, $3, $4, $5)
         on conflict (registration_id) do update set class_id = excluded.class_id, email = excluded.email,
           full_name = excluded.full_name, added_by = excluded.added_by, state = 'waiting',
           created_at = now(), settled_at = null
           where waitlist.state <> 'waiting'
         returning id",
    )
    .bind(class_id)
    .bind(&email)
    .bind(&full_name)
    .bind(registration)
    .bind(actor)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::Conflict)?;
    audit::record(&mut tx, Some(actor), None, "waitlist.added", "waitlist", &id.to_string(), json!({ "classId": class_id }))
        .await?;
    let entry = one(&mut tx, class_id, id).await?;
    tx.commit().await?;
    Ok(Added { entry, created: true })
}

pub async fn remove(pool: &PgPool, actor: Uuid, id: Uuid) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let waiting: bool = sqlx::query_scalar(concat!(
        "select w.state = 'waiting' from waitlist w where w.id = $2 and ",
        is_staff!("w.class_id", "and s.role = 'coordinator'"),
        " for update of w"
    ))
    .bind(actor)
    .bind(id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    if !waiting {
        return Err(StoreError::Conflict);
    }
    sqlx::query("update waitlist set state = 'removed', settled_at = now() where id = $1")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    audit::record(&mut tx, Some(actor), None, "waitlist.removed", "waitlist", &id.to_string(), json!({})).await?;
    tx.commit().await?;
    Ok(())
}

#[derive(sqlx::FromRow)]
struct Head {
    id: Uuid,
    email: String,
    full_name: String,
}

/// Ghi danh `count` người đầu hàng qua đúng đường ghi danh của lớp. Người thiếu tiên quyết vẫn đứng chờ.
pub async fn enroll(
    pool: &PgPool,
    actor: Uuid,
    class_id: Uuid,
    count: i64,
) -> Result<enrollment::Enrolled, StoreError> {
    let mut tx = pool.begin().await?;
    staff::require(&mut tx, actor, class_id, Role::Coordinator).await?;
    // Khóa lớp trước khi chọn người: lần bấm thứ hai đợi rồi mới đọc hàng chờ.
    sqlx::query("select id from classes where id = $1 for no key update").bind(class_id).execute(&mut *tx).await?;
    let head: Vec<Head> = sqlx::query_as(
        "select id, email, full_name from waitlist where class_id = $1 and state = 'waiting'
         order by created_at, id limit $2 for update",
    )
    .bind(class_id)
    .bind(count)
    .fetch_all(&mut *tx)
    .await?;
    let ids: Vec<Uuid> = head.iter().map(|h| h.id).collect();
    let learners: Vec<enrollment::NewLearner> = head
        .into_iter()
        .map(|h| enrollment::NewLearner { email: h.email, full_name: h.full_name })
        .collect();
    let result = enrollment::enroll_in(&mut tx, actor, class_id, &learners, None).await?;
    let blocked: Vec<String> = result.blocked.iter().map(|(email, _)| email.to_lowercase()).collect();
    let settled: Vec<Uuid> = sqlx::query_scalar(
        "update waitlist set state = 'enrolled', settled_at = now()
         where id = any($1) and lower(email) <> all($2) returning id",
    )
    .bind(&ids)
    .bind(&blocked)
    .fetch_all(&mut *tx)
    .await?;
    // Đăng ký đi cùng chỗ chờ coi như đã xử lý.
    sqlx::query(
        "update registrations r set status = 'enrolled', enrollment_id = e.id, class_id = w.class_id,
                handled_by = $2, row_version = r.row_version + 1, updated_at = now()
         from waitlist w
         join users u on lower(u.email) = lower(w.email)
         join enrollments e on e.class_id = w.class_id and e.user_id = u.id
         where w.id = any($1) and r.id = w.registration_id and r.status <> 'enrolled'",
    )
    .bind(&settled)
    .bind(actor)
    .execute(&mut *tx)
    .await?;
    if !settled.is_empty() {
        let detail = json!({ "waitlistIds": settled });
        audit::record(&mut tx, Some(actor), None, "waitlist.enrolled", "class", &class_id.to_string(), detail).await?;
    }
    tx.commit().await?;
    Ok(result)
}
