//! Quản trị tài khoản. Mọi hàm kiểm người gọi là quản trị.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, account, audit, session};

pub struct Grant {
    pub role: String,
    pub organization_id: Option<Uuid>,
}

/// `AdminUser` của người dùng `u`.
macro_rules! user_json {
    () => {
        "jsonb_build_object('id', u.id, 'email', u.email, 'fullName', u.full_name,
           'mfaEnabled', u.mfa_enabled_at is not null, 'disabled', u.disabled_at is not null,
           'roles', coalesce((select jsonb_agg(jsonb_build_object('role', m.role, 'organizationId', m.organization_id)
                                               order by m.role, m.organization_id)
                              from memberships m where m.user_id = u.id), '[]'::jsonb))"
    };
}

pub struct Filter<'a> {
    pub term: &'a str,
    pub role: Option<&'a str>,
    pub disabled: Option<bool>,
}

/// Bộ lọc dùng chung cho danh sách và bản xuất: `$1` từ khóa, `$2` vai trò, `$3` đã khóa.
macro_rules! users_filtered {
    () => {
        concat!(
            "select u.id, u.created_at from users u
             where ($2::text is null or exists (select 1 from memberships m
                                                where m.user_id = u.id and m.role::text = $2))
               and ($3::bool is null or (u.disabled_at is not null) = $3) and ",
            contains_text!("u.full_name || ' ' || u.email", "$1")
        )
    };
}

/// Cột: họ tên, email, vai trò, hai lớp, tình trạng, ngày tạo.
pub async fn export_users(pool: &PgPool, actor: Uuid, filter: &Filter<'_>) -> Result<audit::Rows, StoreError> {
    account::require_admin(&mut *pool.acquire().await?, actor).await?;
    let rows = sqlx::query_scalar(concat!(
        "select array[u.full_name, u.email,
                (select string_agg(m.role::text, ', ' order by m.role) from memberships m where m.user_id = u.id),
                case when u.mfa_enabled_at is null then 'Chưa bật' else 'Đã bật' end,
                case when u.disabled_at is null then 'Hoạt động' else 'Đã khóa' end,
                to_char(u.created_at at time zone 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD HH24:MI')]
         from (",
        users_filtered!(),
        ") f join users u on u.id = f.id order by f.created_at desc, f.id desc limit $4"
    ))
    .bind(filter.term)
    .bind(filter.role)
    .bind(filter.disabled)
    .bind(audit::EXPORT_FETCH)
    .fetch_all(pool)
    .await?;
    audit::exported(pool, actor, "users", rows).await
}

/// Mới tạo trước.
pub async fn list_users(pool: &PgPool, actor: Uuid, filter: &Filter<'_>, page: Paging) -> Result<Value, StoreError> {
    account::require_admin(&mut *pool.acquire().await?, actor).await?;
    Ok(sqlx::query_scalar(listing!(
        users_filtered!(),
        "created_at desc, id desc",
        concat!("(select ", user_json!(), " from users u where u.id = f.id)"),
        "$4",
        "$5"
    ))
    .bind(filter.term)
    .bind(filter.role)
    .bind(filter.disabled)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

pub(crate) async fn one_user(db: &mut PgConnection, id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!("select ", user_json!(), " from users u where u.id = $1"))
        .bind(id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)
}

/// Hồ sơ học tập của một người, ghi danh mới nhất trước. Chỉ quản trị.
pub async fn user_enrollments(pool: &PgPool, actor: Uuid, user_id: Uuid, page: Paging) -> Result<Value, StoreError> {
    let mut db = pool.acquire().await?;
    account::require_admin(&mut db, actor).await?;
    one_user(&mut db, user_id).await?;
    Ok(sqlx::query_scalar(listing!(
        "select e.id, e.created_at from enrollments e where e.user_id = $1 and e.withdrawn_at is null",
        "created_at desc, id desc",
        concat!(
            "(select jsonb_build_object('enrollmentId', e.id, 'classId', cl.id, 'classCode', cl.code,
                 'classTitle', cl.title, 'startsOn', cl.starts_on,
                 'courseTitle', (select co.title from course_versions v join courses co on co.id = v.course_id
                                 where v.id = cl.version_id),
                 'released', exists (select 1 from decisions d where d.enrollment_id = e.id),
                 'certificateCode', ",
            certificate_code!(),
            ") || ",
            progress!(),
            " from enrollments e join classes cl on cl.id = e.class_id where e.id = f.id)"
        ),
        "$2",
        "$3"
    ))
    .bind(user_id)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(&mut *db)
    .await?)
}

/// Email đã có trả `Conflict`.
pub async fn create_user(
    pool: &PgPool,
    actor: Uuid,
    email: &str,
    full_name: &str,
    grants: &[Grant],
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    account::require_admin(&mut tx, actor).await?;
    let user = account::ensure_user(&mut tx, email, full_name).await?;
    if !user.created {
        return Err(StoreError::Conflict);
    }
    insert_grants(&mut tx, user.id, grants).await?;
    let detail = json!({ "roles": describe(grants) });
    audit::record(&mut tx, Some(actor), None, "user.created", "user", &user.id.to_string(), detail).await?;
    let view = one_user(&mut tx, user.id).await?;
    tx.commit().await?;
    Ok(view)
}

/// Xếp hàng mọi thay đổi có thể làm mất quản trị, để hai người không gỡ nhau cùng lúc.
async fn lock_admins(db: &mut PgConnection) -> Result<(), StoreError> {
    sqlx::query("select pg_advisory_xact_lock(hashtextextended('lms.admins', 0))").execute(db).await?;
    Ok(())
}

/// Sau thay đổi vẫn còn ít nhất một quản trị đang hoạt động, không thì `Conflict`.
async fn keep_an_admin(db: &mut PgConnection) -> Result<(), StoreError> {
    let left: bool = sqlx::query_scalar(
        "select exists (select 1 from memberships m join users u on u.id = m.user_id
                        where m.role = 'admin' and u.disabled_at is null)",
    )
    .fetch_one(db)
    .await?;
    left.then_some(()).ok_or(StoreError::Conflict)
}

/// Khóa hoặc mở tài khoản. Khóa thì xóa mọi phiên và liên kết đặt mật khẩu. Không tự khóa mình.
pub async fn set_status(
    pool: &PgPool,
    actor: Uuid,
    user_id: Uuid,
    disabled: bool,
    reason: &str,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    lock_admins(&mut tx).await?;
    account::require_admin(&mut tx, actor).await?;
    lock_user(&mut tx, user_id).await?;
    if actor == user_id && disabled {
        return Err(StoreError::Conflict);
    }
    let changed = sqlx::query(
        "update users set disabled_at = case when $2 then now() end
         where id = $1 and (disabled_at is not null) <> $2",
    )
    .bind(user_id)
    .bind(disabled)
    .execute(&mut *tx)
    .await?
    .rows_affected()
        == 1;
    keep_an_admin(&mut tx).await?;
    if disabled {
        session::delete_all(&mut *tx, user_id).await?;
        sqlx::query("delete from password_tokens where user_id = $1").bind(user_id).execute(&mut *tx).await?;
    }
    if changed {
        let action = if disabled { "user.disabled" } else { "user.enabled" };
        let detail = json!({ "reason": reason });
        audit::record(&mut tx, Some(actor), None, action, "user", &user_id.to_string(), detail).await?;
    }
    let view = one_user(&mut tx, user_id).await?;
    tx.commit().await?;
    Ok(view)
}

/// Thay toàn bộ vai trò và xóa mọi phiên. Không tự bỏ quyền quản trị của mình.
pub async fn set_roles(pool: &PgPool, actor: Uuid, user_id: Uuid, grants: &[Grant]) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    lock_admins(&mut tx).await?;
    account::require_admin(&mut tx, actor).await?;
    lock_user(&mut tx, user_id).await?;
    if actor == user_id && !grants.iter().any(|g| g.role == "admin") {
        return Err(StoreError::Conflict);
    }
    sqlx::query("delete from memberships where user_id = $1").bind(user_id).execute(&mut *tx).await?;
    insert_grants(&mut tx, user_id, grants).await?;
    keep_an_admin(&mut tx).await?;
    session::delete_all(&mut *tx, user_id).await?;
    let detail = json!({ "roles": describe(grants) });
    audit::record(&mut tx, Some(actor), None, "user.roles_changed", "user", &user_id.to_string(), detail).await?;
    let view = one_user(&mut tx, user_id).await?;
    tx.commit().await?;
    Ok(view)
}

pub async fn reset_mfa(pool: &PgPool, actor: Uuid, user_id: Uuid) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    account::require_admin(&mut tx, actor).await?;
    lock_user(&mut tx, user_id).await?;
    sqlx::query(
        "update users set mfa_secret_encrypted = null, mfa_enabled_at = null, mfa_last_step = 0 where id = $1",
    )
    .bind(user_id)
    .execute(&mut *tx)
    .await?;
    session::delete_all(&mut *tx, user_id).await?;
    audit::record(&mut tx, Some(actor), None, "user.mfa_reset", "user", &user_id.to_string(), json!({})).await?;
    tx.commit().await?;
    Ok(())
}

async fn lock_user(db: &mut PgConnection, user_id: Uuid) -> Result<(), StoreError> {
    sqlx::query_scalar::<_, Uuid>("select id from users where id = $1 for update")
        .bind(user_id)
        .fetch_optional(db)
        .await?
        .map(|_| ())
        .ok_or(StoreError::NotFound)
}

async fn insert_grants(db: &mut PgConnection, user_id: Uuid, grants: &[Grant]) -> Result<(), StoreError> {
    for grant in grants {
        // Khóa tổ chức để nó không bị xóa giữa lúc kiểm và lúc ghi.
        if let Some(organization) = grant.organization_id {
            sqlx::query_scalar::<_, Uuid>("select id from organizations where id = $1 for share")
                .bind(organization)
                .fetch_optional(&mut *db)
                .await?
                .ok_or(StoreError::Invalid { field: "roles", message: "Tổ chức không tồn tại." })?;
        }
        sqlx::query(
            "insert into memberships (user_id, organization_id, role) values ($1, $2, $3::role_kind)
             on conflict do nothing",
        )
        .bind(user_id)
        .bind(grant.organization_id)
        .bind(&grant.role)
        .execute(&mut *db)
        .await?;
    }
    Ok(())
}

fn describe(grants: &[Grant]) -> Vec<Value> {
    grants.iter().map(|g| json!({ "role": g.role, "organizationId": g.organization_id })).collect()
}
