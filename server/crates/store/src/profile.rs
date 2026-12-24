//! Đổi mật khẩu và họ tên của mình; quản trị sửa họ tên, email của người khác.
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use crate::{StoreError, account, admin, audit, session};

pub async fn password_hash(pool: &PgPool, user_id: Uuid) -> Result<Option<String>, StoreError> {
    sqlx::query_scalar("select password_hash from users where id = $1")
        .bind(user_id)
        .fetch_optional(pool)
        .await?
        .ok_or(StoreError::NotFound)
}

/// Đổi khi mật khẩu vẫn là `old_hash`. Giữ phiên `keep`, xóa mọi phiên khác và mã đặt lại.
pub async fn change_password(
    pool: &PgPool,
    user_id: Uuid,
    old_hash: &str,
    new_hash: &str,
    keep: &[u8],
) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let changed = sqlx::query("update users set password_hash = $3 where id = $1 and password_hash = $2")
        .bind(user_id)
        .bind(old_hash)
        .bind(new_hash)
        .execute(&mut *tx)
        .await?
        .rows_affected();
    if changed == 0 {
        return Err(StoreError::Conflict);
    }
    sqlx::query("delete from sessions where user_id = $1 and token_hash <> $2")
        .bind(user_id)
        .bind(keep)
        .execute(&mut *tx)
        .await?;
    sqlx::query("delete from password_tokens where user_id = $1").bind(user_id).execute(&mut *tx).await?;
    let id = user_id.to_string();
    audit::record(&mut tx, Some(user_id), None, "user.password_changed", "user", &id, json!({})).await?;
    tx.commit().await?;
    Ok(())
}

/// Đã có chứng chỉ thì `Conflict`.
pub async fn update_name(pool: &PgPool, user_id: Uuid, full_name: &str) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    sqlx::query("select id from users where id = $1 for update").bind(user_id).execute(&mut *tx).await?;
    let certified: bool = sqlx::query_scalar(
        "select exists (select 1 from certificates t join enrollments e on e.id = t.enrollment_id
                        where e.user_id = $1)",
    )
    .bind(user_id)
    .fetch_one(&mut *tx)
    .await?;
    if certified {
        return Err(StoreError::Conflict);
    }
    sqlx::query("update users set full_name = $2 where id = $1")
        .bind(user_id)
        .bind(full_name)
        .execute(&mut *tx)
        .await?;
    let id = user_id.to_string();
    audit::record(&mut tx, Some(user_id), None, "user.profile_updated", "user", &id, json!({})).await?;
    tx.commit().await?;
    Ok(())
}

/// Chỉ quản trị. Đổi email thì xóa mọi phiên và mã đặt lại; email đã có người dùng là `Conflict`.
pub async fn admin_update(
    pool: &PgPool,
    actor: Uuid,
    user_id: Uuid,
    full_name: &str,
    email: &str,
    reason: &str,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    account::require_admin(&mut tx, actor).await?;
    let email_changed: bool =
        sqlx::query_scalar("select lower(email) <> lower($2) from users where id = $1 for update")
            .bind(user_id)
            .bind(email)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or(StoreError::NotFound)?;
    sqlx::query("update users set full_name = $2, email = $3 where id = $1")
        .bind(user_id)
        .bind(full_name)
        .bind(email)
        .execute(&mut *tx)
        .await
        .map_err(|e| match e.as_database_error() {
            Some(d) if d.is_unique_violation() => StoreError::Conflict,
            _ => e.into(),
        })?;
    if email_changed {
        session::delete_all(&mut *tx, user_id).await?;
        sqlx::query("delete from password_tokens where user_id = $1").bind(user_id).execute(&mut *tx).await?;
    }
    let detail = json!({ "reason": reason, "emailChanged": email_changed });
    audit::record(&mut tx, Some(actor), None, "user.profile_changed", "user", &user_id.to_string(), detail).await?;
    let view = admin::one_user(&mut tx, user_id).await?;
    tx.commit().await?;
    Ok(view)
}
