//! Thư mời nhận chỗ. Người ngoài chỉ có token; database giữ băm. Khóa: đơn, lớp, chỗ, ghi danh.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, audit};

/// Chỗ `s`, đơn `o`, lớp `cl` còn nhận người: đang mời, đơn đã xác nhận và chưa quá hạn, lớp chưa hủy.
macro_rules! seat_waiting {
    () => {
        concat!(
            "s.state = 'invited' and o.status in ('confirmed', 'paid') and o.expires_on >= ",
            today!(),
            " and cl.cancelled_at is null"
        )
    };
}

macro_rules! seat_joins {
    () => {
        " join orders o on o.id = s.order_id
          join organizations g on g.id = o.organization_id
          join classes cl on cl.id = o.class_id "
    };
}

#[derive(sqlx::FromRow)]
pub struct Draft {
    pub email: String,
    pub full_name: String,
    pub organization_name: String,
    pub class_title: String,
}

/// Nội dung thư cho một chỗ; `None` khi không còn gì để mời. Đại diện đã bị ngừng thì thư đã xếp vẫn gửi.
pub async fn draft(pool: &PgPool, seat_id: Uuid) -> Result<Option<Draft>, StoreError> {
    Ok(sqlx::query_as(concat!(
        "select s.assignee_email as email, s.assignee_name as full_name, g.name as organization_name,
                cl.title as class_title from seats s",
        seat_joins!(),
        "where s.id = $1 and ",
        seat_waiting!()
    ))
    .bind(seat_id)
    .fetch_optional(pool)
    .await?)
}

/// Thay thư đang mở bằng token mới, hạn 14 ngày nhưng không quá hạn đơn.
/// `false` khi chỗ đã đổi người hoặc không còn mời được.
pub async fn issue(pool: &PgPool, seat_id: Uuid, email: &str, token_hash: &[u8]) -> Result<bool, StoreError> {
    let mut tx = pool.begin().await?;
    lock_order(&mut tx, seat_id).await?;
    sqlx::query("select id from seats where id = $1 for update").bind(seat_id).execute(&mut *tx).await?;
    let ends: Option<bool> = sqlx::query_scalar(concat!(
        "select s.assignee_email = $2 from seats s",
        seat_joins!(),
        "where s.id = $1 and ",
        seat_waiting!()
    ))
    .bind(seat_id)
    .bind(email)
    .fetch_optional(&mut *tx)
    .await?;
    if ends != Some(true) {
        return Ok(false);
    }
    sqlx::query(
        "update invitations set revoked_at = now() where seat_id = $1 and accepted_at is null and revoked_at is null",
    )
    .bind(seat_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query(
        "insert into invitations (token_hash, seat_id, expires_at)
         select $2, s.id, least(now() + interval '14 days',
                  (o.expires_on + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh')
         from seats s join orders o on o.id = s.order_id where s.id = $1",
    )
    .bind(seat_id)
    .bind(token_hash)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(true)
}

async fn lock_order(db: &mut PgConnection, seat_id: Uuid) -> Result<(), StoreError> {
    sqlx::query("select o.id from orders o join seats s on s.order_id = o.id where s.id = $1 for no key update of o")
        .bind(seat_id)
        .execute(db)
        .await?;
    Ok(())
}

/// Thư còn hiệu lực của token `$1`, người nhận chưa bị khóa.
macro_rules! live_invitation {
    ($select:literal) => {
        concat!(
            "select ", $select, " from invitations i join seats s on s.id = i.seat_id",
            seat_joins!(),
            "left join users u on lower(u.email) = lower(s.assignee_email)
             where i.token_hash = $1 and i.accepted_at is null and i.revoked_at is null and i.expires_at > now()
               and u.disabled_at is null and ",
            seat_waiting!()
        )
    };
}

/// `{fullName, email, organizationName, classTitle, startsOn, needsPassword}`.
pub async fn lookup(pool: &PgPool, token_hash: &[u8]) -> Result<Value, StoreError> {
    sqlx::query_scalar(live_invitation!(
        "jsonb_build_object('fullName', s.assignee_name, 'email', s.assignee_email, 'organizationName', g.name,
           'classTitle', cl.title, 'startsOn', cl.starts_on, 'needsPassword', u.password_hash is null)"
    ))
    .bind(token_hash)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)
}

#[derive(sqlx::FromRow)]
struct Target {
    seat_id: Uuid,
    email: String,
    full_name: String,
    order_id: Uuid,
    class_id: Uuid,
    organization_id: Uuid,
}

const NEEDS_PASSWORD: StoreError =
    StoreError::Invalid { field: "password", message: "Cần đặt mật khẩu từ 12 đến 128 ký tự." };

/// Tạo hoặc lấy tài khoản theo email của chỗ. Mật khẩu chỉ đặt khi tài khoản chưa có.
async fn account_for(db: &mut PgConnection, target: &Target, hash: Option<&str>) -> Result<Uuid, StoreError> {
    sqlx::query("insert into users (email, full_name) values ($1, $2) on conflict ((lower(email))) do nothing")
        .bind(&target.email)
        .bind(&target.full_name)
        .execute(&mut *db)
        .await?;
    let (id, has_password, disabled): (Uuid, bool, bool) = sqlx::query_as(
        "select id, password_hash is not null, disabled_at is not null from users
         where lower(email) = lower($1) for no key update",
    )
    .bind(&target.email)
    .fetch_one(&mut *db)
    .await?;
    if disabled {
        return Err(StoreError::NotFound);
    }
    if !has_password {
        sqlx::query("update users set password_hash = $2 where id = $1")
            .bind(id)
            .bind(hash.ok_or(NEEDS_PASSWORD)?)
            .execute(db)
            .await?;
    }
    Ok(id)
}

/// Ghi danh mới, hoặc nối ghi danh sẵn có chưa thuộc chỗ nào (người đã rút được ghi danh lại).
async fn enrollment_for(db: &mut PgConnection, target: &Target, user: Uuid) -> Result<Uuid, StoreError> {
    let new: Option<Uuid> = sqlx::query_scalar(
        "insert into enrollments (class_id, user_id, organization_id) values ($1, $2, $3)
         on conflict (class_id, user_id) do nothing returning id",
    )
    .bind(target.class_id)
    .bind(user)
    .bind(target.organization_id)
    .fetch_optional(&mut *db)
    .await?;
    if let Some(id) = new {
        return Ok(id);
    }
    let id: Uuid = sqlx::query_scalar(
        "update enrollments set organization_id = coalesce(organization_id, $3), withdrawn_at = null,
                withdraw_reason = null
         where class_id = $1 and user_id = $2 returning id",
    )
    .bind(target.class_id)
    .bind(user)
    .bind(target.organization_id)
    .fetch_one(&mut *db)
    .await?;
    let linked: bool = sqlx::query_scalar("select exists (select 1 from seats where enrollment_id = $1)")
        .bind(id)
        .fetch_one(db)
        .await?;
    if linked {
        return Err(StoreError::Conflict);
    }
    Ok(id)
}

/// Nhận chỗ trong một transaction. Token hết hạn, đã hủy hoặc đã dùng là `NotFound`.
pub async fn accept(pool: &PgPool, token_hash: &[u8], password_hash: Option<&str>) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let seat_id: Uuid = sqlx::query_scalar("select seat_id from invitations where token_hash = $1")
        .bind(token_hash)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(StoreError::NotFound)?;
    lock_order(&mut tx, seat_id).await?;
    sqlx::query(
        "select cl.id from classes cl join orders o on o.class_id = cl.id join seats s on s.order_id = o.id
         where s.id = $1 for no key update of cl",
    )
    .bind(seat_id)
    .execute(&mut *tx)
    .await?;
    sqlx::query("select id from seats where id = $1 for update").bind(seat_id).execute(&mut *tx).await?;
    let target: Target = sqlx::query_as(live_invitation!(
        "s.id as seat_id, s.assignee_email as email, s.assignee_name as full_name, o.id as order_id,
         cl.id as class_id, o.organization_id"
    ))
    .bind(token_hash)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    let user = account_for(&mut tx, &target, password_hash).await?;
    sqlx::query("insert into memberships (user_id, role) values ($1, 'learner') on conflict do nothing")
        .bind(user)
        .execute(&mut *tx)
        .await?;
    let enrollment = enrollment_for(&mut tx, &target, user).await?;
    // Người đã có kết quả công bố thì chỗ xong luôn.
    sqlx::query(
        "update seats set enrollment_id = $2, updated_at = now(), state = case
           when exists (select 1 from decisions d where d.enrollment_id = $2) then 'completed'::seat_state
           else 'learning'::seat_state end
         where id = $1",
    )
    .bind(target.seat_id)
    .bind(enrollment)
    .execute(&mut *tx)
    .await?;
    sqlx::query("update invitations set accepted_at = now() where token_hash = $1")
        .bind(token_hash)
        .execute(&mut *tx)
        .await?;
    let detail = json!({ "orderId": target.order_id, "enrollmentId": enrollment });
    let organization = Some(target.organization_id);
    let id = target.seat_id.to_string();
    audit::record(&mut tx, Some(user), organization, "seat.accepted", "seat", &id, detail).await?;
    tx.commit().await?;
    Ok(())
}
