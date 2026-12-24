//! Tài khoản: tra cứu khi đăng nhập, hồ sơ của chính mình, tạo người dùng.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, jobs};

#[derive(sqlx::FromRow)]
pub struct Credentials {
    pub id: Uuid,
    pub password_hash: Option<String>,
    pub disabled: bool,
}

pub async fn credentials(pool: &PgPool, email: &str) -> Result<Option<Credentials>, StoreError> {
    Ok(sqlx::query_as(
        "select id, password_hash, disabled_at is not null as disabled from users where lower(email) = lower($1)",
    )
    .bind(email)
    .fetch_optional(pool)
    .await?)
}

/// `{id, email, fullName, roles}` của chính người gọi.
pub async fn profile(pool: &PgPool, user_id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(
        "select jsonb_build_object('id', u.id, 'email', u.email, 'fullName', u.full_name, 'roles', coalesce(
           (select jsonb_agg(jsonb_build_object('role', m.role, 'organizationId', m.organization_id)
                             order by m.role, m.organization_id)
            from memberships m where m.user_id = u.id), '[]'::jsonb))
         from users u where u.id = $1",
    )
    .bind(user_id)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)
}

pub async fn is_admin(pool: &PgPool, user_id: Uuid) -> Result<bool, StoreError> {
    match require_admin(&mut *pool.acquire().await?, user_id).await {
        Ok(()) => Ok(true),
        Err(StoreError::NotFound) => Ok(false),
        Err(e) => Err(e),
    }
}

pub(crate) async fn admin(db: &mut PgConnection, user_id: Uuid) -> Result<bool, StoreError> {
    match require_admin(db, user_id).await {
        Ok(()) => Ok(true),
        Err(StoreError::NotFound) => Ok(false),
        Err(e) => Err(e),
    }
}

/// Không phải quản trị thì `NotFound`.
pub(crate) async fn require_admin(db: &mut PgConnection, user_id: Uuid) -> Result<(), StoreError> {
    let admin: bool =
        sqlx::query_scalar("select exists (select 1 from memberships where user_id = $1 and role = 'admin')")
            .bind(user_id)
            .fetch_one(db)
            .await?;
    admin.then_some(()).ok_or(StoreError::NotFound)
}

pub struct EnsuredUser {
    pub id: Uuid,
    /// Vừa tạo; đã xếp thư đặt mật khẩu.
    pub created: bool,
}

/// Lấy hoặc tạo người dùng theo email, trong transaction của người gọi. Có rồi thì giữ nguyên tên.
/// Người mới được xếp việc `password_setup`. Người gọi tự kiểm email, tự ghi vai trò và nhật ký.
pub async fn ensure_user(tx: &mut PgConnection, email: &str, full_name: &str) -> Result<EnsuredUser, StoreError> {
    let new: Option<Uuid> = sqlx::query_scalar(
        "insert into users (email, full_name) values ($1, $2) on conflict ((lower(email))) do nothing returning id",
    )
    .bind(email)
    .bind(full_name)
    .fetch_optional(&mut *tx)
    .await?;
    if let Some(id) = new {
        jobs::enqueue(tx, jobs::PASSWORD_SETUP, json!({ "user_id": id })).await?;
        return Ok(EnsuredUser { id, created: true });
    }
    let id = sqlx::query_scalar("select id from users where lower(email) = lower($1)")
        .bind(email)
        .fetch_one(tx)
        .await?;
    Ok(EnsuredUser { id, created: false })
}
