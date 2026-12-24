//! Quản trị tài khoản. Mọi hàm kiểm người gọi là quản trị.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, account, audit, session};

pub struct Grant {
    pub role: String,
    pub organization_id: Option<Uuid>,
}

const USERS: &str = "select jsonb_build_object(
     'id', u.id, 'email', u.email, 'fullName', u.full_name,
     'mfaEnabled', u.mfa_enabled_at is not null, 'disabled', u.disabled_at is not null,
     'roles', coalesce((select jsonb_agg(jsonb_build_object('role', m.role, 'organizationId', m.organization_id)
                                         order by m.role, m.organization_id)
                        from memberships m where m.user_id = u.id), '[]'::jsonb))
   from users u
   where ($1::uuid is null or u.id = $1)
     and ($2 = '' or position(lower($2) in lower(u.email)) > 0 or position(lower($2) in lower(u.full_name)) > 0)
     and ($3::uuid is null or (u.created_at, u.id) < (select c.created_at, c.id from users c where c.id = $3))
   order by u.created_at desc, u.id desc
   limit $4";

/// Mới tạo trước. `after` là id dòng cuối của trang trước.
pub async fn list_users(
    pool: &PgPool,
    actor: Uuid,
    query: &str,
    after: Option<Uuid>,
    limit: i64,
) -> Result<Vec<Value>, StoreError> {
    account::require_admin(&mut *pool.acquire().await?, actor).await?;
    Ok(sqlx::query_scalar(USERS)
        .bind(None::<Uuid>)
        .bind(query)
        .bind(after)
        .bind(limit)
        .fetch_all(pool)
        .await?)
}

async fn one_user(db: &mut PgConnection, id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(USERS)
        .bind(Some(id))
        .bind("")
        .bind(None::<Uuid>)
        .bind(1_i64)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)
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

/// Thay toàn bộ vai trò và xóa mọi phiên. Không tự bỏ quyền quản trị của mình.
pub async fn set_roles(pool: &PgPool, actor: Uuid, user_id: Uuid, grants: &[Grant]) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    account::require_admin(&mut tx, actor).await?;
    lock_user(&mut tx, user_id).await?;
    if actor == user_id && !grants.iter().any(|g| g.role == "admin") {
        return Err(StoreError::Conflict);
    }
    sqlx::query("delete from memberships where user_id = $1").bind(user_id).execute(&mut *tx).await?;
    insert_grants(&mut tx, user_id, grants).await?;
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
