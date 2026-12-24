//! Chỗ học của đơn: xem, gán, thay, thu và gửi lại thư. Khóa theo thứ tự đơn rồi chỗ.
use std::collections::{HashMap, HashSet};

use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, audit, enrollment::NewLearner, idempotency, jobs, order};

/// `Seat` của chỗ `s`.
macro_rules! seat_json {
    () => {
        concat!(
            "(select jsonb_build_object('id', s.id, 'position', s.position, 'state', s.state,
                 'email', s.assignee_email, 'fullName', s.assignee_name,
                 'passed', (select d.passed from decisions d where d.enrollment_id = e.id),
                 'certificateCode', ",
            certificate_code!(),
            ") from seats s left join enrollments e on e.id = s.enrollment_id where s.id = "
        )
    };
}

async fn require_order(db: &mut PgConnection, actor: Uuid, order_id: Uuid) -> Result<(), StoreError> {
    let found: bool = sqlx::query_scalar(concat!(
        "select exists (select 1 from orders o where o.id = $2 and o.organization_id is not null and ",
        sees_organization!("o.organization_id"),
        ")"
    ))
    .bind(actor)
    .bind(order_id)
    .fetch_one(db)
    .await?;
    found.then_some(()).ok_or(StoreError::NotFound)
}

/// Theo thứ tự chỗ.
pub async fn list(
    pool: &PgPool,
    actor: Uuid,
    order_id: Uuid,
    term: &str,
    state: Option<&str>,
    page: Paging,
) -> Result<Value, StoreError> {
    require_order(&mut *pool.acquire().await?, actor, order_id).await?;
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select s.id, s.position from seats s join orders o on o.id = s.order_id where o.id = $2 and ",
            sees_organization!("o.organization_id"),
            " and ($4::text is null or s.state::text = $4) and ",
            contains_text!("concat_ws(' ', s.assignee_name, s.assignee_email)", "$3")
        ),
        "position, id",
        concat!(seat_json!(), "f.id)"),
        "$5",
        "$6"
    ))
    .bind(actor)
    .bind(order_id)
    .bind(term)
    .bind(state)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

async fn one(db: &mut PgConnection, seat_id: Uuid) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(concat!("select ", seat_json!(), "$1)")).bind(seat_id).fetch_one(db).await?)
}

/// Cho bản xem trước file nhập: số chỗ trống và email đã có trong đơn (chữ thường).
pub async fn import_context(pool: &PgPool, actor: Uuid, order_id: Uuid) -> Result<(i64, HashSet<String>), StoreError> {
    let mut db = pool.acquire().await?;
    require_order(&mut db, actor, order_id).await?;
    let free: i64 = sqlx::query_scalar("select count(*) from seats where order_id = $1 and state = 'unassigned'")
        .bind(order_id)
        .fetch_one(&mut *db)
        .await?;
    let taken: Vec<String> = sqlx::query_scalar(
        "select lower(assignee_email) from seats where order_id = $1 and assignee_email is not null",
    )
    .bind(order_id)
    .fetch_all(&mut *db)
    .await?;
    Ok((free, taken.into_iter().collect()))
}

/// Vị trí (từ 0) của những người trùng email trong danh sách hoặc đã có trong đơn.
async fn duplicates(
    db: &mut PgConnection,
    order_id: Uuid,
    people: &[NewLearner],
) -> Result<Vec<(usize, &'static str)>, StoreError> {
    let emails: Vec<&str> = people.iter().map(|p| p.email.as_str()).collect();
    // So bằng `lower` của database, đúng như khóa duy nhất.
    let rows: Vec<(String, bool)> = sqlx::query_as(
        "select lower(x.email), exists (select 1 from seats s
                  where s.order_id = $1 and lower(s.assignee_email) = lower(x.email))
         from unnest($2::text[]) with ordinality x(email, n) order by x.n",
    )
    .bind(order_id)
    .bind(emails)
    .fetch_all(db)
    .await?;
    let mut seen = HashMap::new();
    let mut bad = Vec::new();
    for (index, (email, assigned)) in rows.into_iter().enumerate() {
        if assigned {
            bad.push((index, "Email đã có trong đơn."));
        } else if seen.insert(email, index).is_some() {
            bad.push((index, "Email trùng trong danh sách."));
        }
    }
    Ok(bad)
}

/// Gán vào các chỗ trống theo thứ tự và xếp thư mời. Được tất cả hoặc không ai.
pub async fn assign(
    pool: &PgPool,
    actor: Uuid,
    order_id: Uuid,
    people: &[NewLearner],
    request: idempotency::Request,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_order(&mut tx, actor, order_id).await?;
    if let Some(done) = idempotency::replay(&mut tx, actor, request).await? {
        return Ok(done);
    }
    let held = order::lock(&mut tx, actor, order_id).await?;
    held.require_open()?;
    let bad = duplicates(&mut tx, order_id, people).await?;
    if !bad.is_empty() {
        return Err(StoreError::People(bad));
    }
    let free: Vec<Uuid> = sqlx::query_scalar(
        "select id from seats where order_id = $1 and state = 'unassigned' order by position limit $2 for update",
    )
    .bind(order_id)
    .bind(i64::try_from(people.len()).map_err(|_| StoreError::NotEnoughSeats)?)
    .fetch_all(&mut *tx)
    .await?;
    if free.len() < people.len() {
        return Err(StoreError::NotEnoughSeats);
    }
    let emails: Vec<&str> = people.iter().map(|p| p.email.as_str()).collect();
    let names: Vec<&str> = people.iter().map(|p| p.full_name.as_str()).collect();
    sqlx::query(
        "update seats s set state = 'invited', assignee_email = x.email, assignee_name = x.name,
                enrollment_id = null, updated_at = now()
         from unnest($1::uuid[], $2::text[], $3::text[]) x(id, email, name) where s.id = x.id",
    )
    .bind(&free)
    .bind(emails)
    .bind(names)
    .execute(&mut *tx)
    .await?;
    let mails = free.iter().map(|id| json!({ "seat_id": id })).collect();
    jobs::enqueue_each(&mut tx, jobs::SEAT_INVITATION, mails).await?;
    let detail = json!({ "assigned": free.len() });
    let organization = Some(held.organization_id);
    audit::record(&mut tx, Some(actor), organization, "seats.assigned", "order", &order_id.to_string(), detail).await?;
    let response = json!({ "assigned": free.len() });
    idempotency::save(&mut tx, actor, request, 200, &response).await?;
    tx.commit().await?;
    Ok(response)
}

#[derive(sqlx::FromRow)]
struct Held {
    state: String,
    email: Option<String>,
    started: bool,
}

/// Khóa đơn rồi chỗ. Chỗ của đơn người gọi không thấy là `NotFound`.
async fn lock(db: &mut PgConnection, actor: Uuid, seat_id: Uuid) -> Result<(Uuid, order::Locked, Held), StoreError> {
    let order_id: Uuid = sqlx::query_scalar("select order_id from seats where id = $1")
        .bind(seat_id)
        .fetch_optional(&mut *db)
        .await?
        .ok_or(StoreError::NotFound)?;
    let locked = order::lock(&mut *db, actor, order_id).await?;
    sqlx::query("select id from seats where id = $1 for update").bind(seat_id).execute(&mut *db).await?;
    // Người đã rút hoặc lớp đã hủy thì chỗ được trả lại, như trigger `seats_guard`.
    let held = sqlx::query_as(
        "select s.state::text as state, s.assignee_email as email,
                s.state in ('learning', 'completed') and not exists (
                  select 1 from enrollments e join classes c on c.id = e.class_id
                  where e.id = s.enrollment_id and (e.withdrawn_at is not null or c.cancelled_at is not null)) as started
         from seats s where s.id = $1",
    )
    .bind(seat_id)
    .fetch_one(db)
    .await?;
    Ok((order_id, locked, held))
}

async fn revoke(db: &mut PgConnection, seat_id: Uuid) -> Result<(), StoreError> {
    sqlx::query(
        "update invitations set revoked_at = now() where seat_id = $1 and accepted_at is null and revoked_at is null",
    )
    .bind(seat_id)
    .execute(db)
    .await?;
    Ok(())
}

async fn audit_seat(
    db: &mut PgConnection,
    actor: Uuid,
    organization: Uuid,
    action: &str,
    seat_id: Uuid,
    order_id: Uuid,
) -> Result<(), StoreError> {
    let detail = json!({ "orderId": order_id });
    audit::record(db, Some(actor), Some(organization), action, "seat", &seat_id.to_string(), detail).await
}

/// Thay người khi chưa bắt đầu học. Cùng email thì chỉ sửa tên, không gửi thư.
pub async fn replace(pool: &PgPool, actor: Uuid, seat_id: Uuid, person: &NewLearner) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (order_id, locked, held) = lock(&mut tx, actor, seat_id).await?;
    locked.require_open()?;
    let Some(current) = held.email else {
        return Err(StoreError::Conflict);
    };
    if current.to_lowercase() == person.email.to_lowercase() {
        if !held.started {
            sqlx::query("update seats set assignee_name = $2, updated_at = now() where id = $1")
                .bind(seat_id)
                .bind(&person.full_name)
                .execute(&mut *tx)
                .await?;
        }
    } else {
        if held.started {
            return Err(StoreError::SeatInUse);
        }
        if !duplicates(&mut tx, order_id, std::slice::from_ref(person)).await?.is_empty() {
            return Err(StoreError::Invalid { field: "email", message: "Email đã có trong đơn." });
        }
        revoke(&mut tx, seat_id).await?;
        sqlx::query(
            "update seats set state = 'invited', assignee_email = $2, assignee_name = $3, enrollment_id = null,
                    updated_at = now() where id = $1",
        )
        .bind(seat_id)
        .bind(&person.email)
        .bind(&person.full_name)
        .execute(&mut *tx)
        .await?;
        jobs::enqueue(&mut tx, jobs::SEAT_INVITATION, json!({ "seat_id": seat_id })).await?;
        audit_seat(&mut tx, actor, locked.organization_id, "seat.replaced", seat_id, order_id).await?;
    }
    let view = one(&mut tx, seat_id).await?;
    tx.commit().await?;
    Ok(view)
}

/// Thu chỗ chưa bắt đầu học. Chỗ đã trống giữ nguyên.
pub async fn release(pool: &PgPool, actor: Uuid, seat_id: Uuid) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (order_id, locked, held) = lock(&mut tx, actor, seat_id).await?;
    if held.state != "unassigned" {
        if held.started {
            return Err(StoreError::SeatInUse);
        }
        revoke(&mut tx, seat_id).await?;
        sqlx::query(
            "update seats set state = 'unassigned', assignee_email = null, assignee_name = null, enrollment_id = null,
                    updated_at = now() where id = $1",
        )
        .bind(seat_id)
        .execute(&mut *tx)
        .await?;
        audit_seat(&mut tx, actor, locked.organization_id, "seat.released", seat_id, order_id).await?;
    }
    let view = one(&mut tx, seat_id).await?;
    tx.commit().await?;
    Ok(view)
}

/// Gửi lại thư. `commit` sai thì chỉ kiểm, để giới hạn tần suất tính sau khi đã kiểm quyền.
pub async fn resend(pool: &PgPool, actor: Uuid, seat_id: Uuid, commit: bool) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let (order_id, locked, held) = lock(&mut tx, actor, seat_id).await?;
    locked.require_open()?;
    match held.state.as_str() {
        "invited" => {}
        "unassigned" => return Err(StoreError::Conflict),
        _ => return Err(StoreError::SeatInUse),
    }
    if commit {
        revoke(&mut tx, seat_id).await?;
        jobs::enqueue(&mut tx, jobs::SEAT_INVITATION, json!({ "seat_id": seat_id })).await?;
        audit_seat(&mut tx, actor, locked.organization_id, "seat.invitation_resent", seat_id, order_id).await?;
        tx.commit().await?;
    }
    Ok(())
}
