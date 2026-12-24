//! Doanh nghiệp và người đại diện. Đại diện chỉ thấy tổ chức của mình; người khác `NotFound`.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, account, audit, enrollment::NewLearner};

/// `Organization` của dòng `g`.
macro_rules! organization_json {
    () => {
        "jsonb_build_object('id', g.id, 'name', g.name, 'taxCode', g.tax_code, 'active', g.deactivated_at is null,
           'orders', (select count(*) from orders o where o.organization_id = g.id),
           'learners', (select count(distinct e.user_id) from enrollments e
                        where e.organization_id = g.id and e.withdrawn_at is null))"
    };
}

pub(crate) async fn require_back_office(db: &mut PgConnection, actor: Uuid) -> Result<(), StoreError> {
    let allowed: bool = sqlx::query_scalar(concat!("select ", is_back_office!()))
        .bind(actor)
        .fetch_one(db)
        .await?;
    allowed.then_some(()).ok_or(StoreError::NotFound)
}

/// `status`: `active`, `inactive`.
pub async fn list(
    pool: &PgPool,
    actor: Uuid,
    term: &str,
    status: Option<&str>,
    page: Paging,
) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select g.id, g.name from organizations g where ",
            sees_organization!("g.id"),
            " and ($3::text is null or (g.deactivated_at is null) = ($3 = 'active')) and ",
            contains_text!("g.name || ' ' || coalesce(g.tax_code, '')", "$2")
        ),
        "name, id",
        concat!("(select ", organization_json!(), " from organizations g where g.id = f.id)"),
        "$4",
        "$5"
    ))
    .bind(actor)
    .bind(term)
    .bind(status)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// `OrganizationDetail`.
async fn one(db: &mut PgConnection, actor: Uuid, id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!(
        "select ",
        organization_json!(),
        " || jsonb_build_object('representatives', (select coalesce(jsonb_agg(jsonb_build_object(
               'id', u.id, 'email', u.email, 'fullName', u.full_name) order by u.full_name, u.id), '[]'::jsonb)
             from memberships m join users u on u.id = m.user_id
             where m.organization_id = g.id and m.role = 'employer'))
         from organizations g where g.id = $2 and ",
        sees_organization!("g.id")
    ))
    .bind(actor)
    .bind(id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

pub async fn detail(pool: &PgPool, actor: Uuid, id: Uuid) -> Result<Value, StoreError> {
    one(&mut *pool.acquire().await?, actor, id).await
}

/// Trùng mã số thuế ở khóa duy nhất là xung đột.
fn duplicate(e: sqlx::Error) -> StoreError {
    match e.as_database_error() {
        Some(d) if d.is_unique_violation() => StoreError::Conflict,
        _ => e.into(),
    }
}

async fn summary(db: &mut PgConnection, id: Uuid) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(concat!("select ", organization_json!(), " from organizations g where g.id = $1"))
        .bind(id)
        .fetch_one(db)
        .await?)
}

pub async fn create(pool: &PgPool, actor: Uuid, name: &str, tax_code: Option<&str>) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_back_office(&mut tx, actor).await?;
    let id: Uuid = sqlx::query_scalar("insert into organizations (name, tax_code) values ($1, $2) returning id")
        .bind(name)
        .bind(tax_code)
        .fetch_one(&mut *tx)
        .await
        .map_err(duplicate)?;
    audit::record(&mut tx, Some(actor), Some(id), "organization.created", "organization", &id.to_string(), json!({}))
        .await?;
    let view = summary(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}

pub async fn update(
    pool: &PgPool,
    actor: Uuid,
    id: Uuid,
    name: &str,
    tax_code: Option<&str>,
    active: bool,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_back_office(&mut tx, actor).await?;
    let changed = sqlx::query(
        "update organizations set name = $2, tax_code = $3,
                deactivated_at = case when $4 then null else coalesce(deactivated_at, now()) end
         where id = $1",
    )
    .bind(id)
    .bind(name)
    .bind(tax_code)
    .bind(active)
    .execute(&mut *tx)
    .await
    .map_err(duplicate)?
    .rows_affected();
    if changed == 0 {
        return Err(StoreError::NotFound);
    }
    let detail = json!({ "active": active });
    audit::record(&mut tx, Some(actor), Some(id), "organization.updated", "organization", &id.to_string(), detail)
        .await?;
    let view = summary(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}

/// Thay toàn bộ đại diện, chỉ quản trị. `people` không trùng email. Người mới được gửi thư đặt mật khẩu.
pub async fn set_representatives(
    pool: &PgPool,
    actor: Uuid,
    id: Uuid,
    people: &[NewLearner],
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    account::require_admin(&mut tx, actor).await?;
    sqlx::query_scalar::<_, Uuid>("select id from organizations where id = $1 for no key update")
        .bind(id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(StoreError::NotFound)?;
    let mut users = Vec::with_capacity(people.len());
    for person in people {
        users.push(account::ensure_user(&mut tx, &person.email, &person.full_name).await?.id);
    }
    sqlx::query("delete from memberships where organization_id = $1 and role = 'employer' and user_id <> all($2)")
        .bind(id)
        .bind(&users)
        .execute(&mut *tx)
        .await?;
    sqlx::query(
        "insert into memberships (user_id, organization_id, role)
         select u, $1, 'employer' from unnest($2::uuid[]) u on conflict do nothing",
    )
    .bind(id)
    .bind(&users)
    .execute(&mut *tx)
    .await?;
    let detail = json!({ "userIds": users });
    audit::record(&mut tx, Some(actor), Some(id), "organization.representatives", "organization", &id.to_string(), detail)
        .await?;
    let view = one(&mut tx, actor, id).await?;
    tx.commit().await?;
    Ok(view)
}
