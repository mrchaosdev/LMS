//! Khóa học và thông tin danh mục. Quản trị thấy mọi khóa, chủ khóa chỉ khóa của mình.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, audit};

/// Người gọi (`$1`) sửa được khóa `c`.
macro_rules! manages {
    () => {
        concat!(
            "(", is_admin!(),
            " or (c.owner_id = $1 and exists (select 1 from memberships o
                  where o.user_id = $1 and o.role = 'course_owner' and o.organization_id is null)))"
        )
    };
}

pub struct Filter<'a> {
    pub term: &'a str,
    pub field: Option<&'a str>,
    pub listed: Option<bool>,
}

/// Xếp theo tên. Không phải quản trị hay chủ khóa thì `NotFound`.
pub async fn list(pool: &PgPool, actor: Uuid, filter: &Filter<'_>, page: Paging) -> Result<Value, StoreError> {
    let allowed: bool = sqlx::query_scalar(
        "select exists (select 1 from memberships where user_id = $1 and organization_id is null
                        and role in ('course_owner', 'admin'))",
    )
    .bind(actor)
    .fetch_one(pool)
    .await?;
    if !allowed {
        return Err(StoreError::NotFound);
    }
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select c.id, c.title from courses c where ",
            manages!(),
            " and ($3::text is null or c.field::text = $3)
              and ($4::bool is null or (c.listed_at is not null) = $4) and ",
            contains_text!("c.title || ' ' || c.code || ' ' || c.summary", "$2")
        ),
        "title, id",
        concat!(
            "(select jsonb_build_object('id', c.id, 'code', c.code, 'title', c.title, 'slug', c.slug,
                 'field', c.field, 'level', c.level, 'listed', c.listed_at is not null,
                 'publishedVersion', (select max(v.number) from course_versions v
                                      where v.course_id = c.id and v.status = 'published'),
                 'runningClasses', (select count(*) from classes cl join course_versions v on v.id = cl.version_id
                                    where v.course_id = c.id and ",
            today!(),
            " between cl.starts_on and cl.ends_on),
                 'learners', (select count(distinct e.user_id) from enrollments e
                              join classes cl on cl.id = e.class_id
                              join course_versions v on v.id = cl.version_id where v.course_id = c.id and e.withdrawn_at is null))
               from courses c where c.id = f.id)"
        ),
        "$5",
        "$6"
    ))
    .bind(actor)
    .bind(filter.term)
    .bind(filter.field)
    .bind(filter.listed)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// `Listing` của một khóa người gọi quản lý.
async fn view(db: &mut PgConnection, actor: Uuid, course_id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!(
        "select jsonb_build_object('id', c.id, 'code', c.code, 'version', c.row_version,
                'listed', c.listed_at is not null, 'title', c.title, 'slug', c.slug, 'field', c.field,
                'level', c.level, 'summary', c.summary, 'outcomes', c.outcomes, 'audience', c.audience,
                'prerequisites', c.prerequisites, 'hours', c.hours, 'priceVnd', c.price_vnd,
                'validityMonths', c.validity_months)
         from courses c where c.id = $2 and ",
        manages!()
    ))
    .bind(actor)
    .bind(course_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

pub async fn listing(pool: &PgPool, actor: Uuid, course_id: Uuid) -> Result<Value, StoreError> {
    view(&mut *pool.acquire().await?, actor, course_id).await
}

/// Đã qua kiểm ở `api`.
pub struct Listing {
    pub version: i32,
    pub listed: bool,
    pub title: String,
    pub slug: String,
    pub field: String,
    pub level: String,
    pub summary: String,
    pub outcomes: Vec<String>,
    pub audience: Vec<String>,
    pub prerequisites: Vec<String>,
    pub hours: Option<i32>,
    pub price_vnd: Option<i64>,
    pub validity_months: Option<i32>,
}

const SLUG_TAKEN: StoreError = StoreError::Invalid { field: "slug", message: "Đường dẫn này đã dùng cho khóa khác." };

pub async fn save(pool: &PgPool, actor: Uuid, course_id: Uuid, new: &Listing) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (version, published): (i32, bool) = sqlx::query_as(concat!(
        "select c.row_version, exists (select 1 from course_versions v
                                       where v.course_id = c.id and v.status = 'published')
         from courses c where c.id = $2 and ",
        manages!(),
        " for no key update of c"
    ))
    .bind(actor)
    .bind(course_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    if version != new.version {
        return Err(StoreError::Conflict);
    }
    if new.listed && !published {
        return Err(StoreError::Invalid { field: "listed", message: "Khóa chưa có phiên bản đã xuất bản." });
    }
    let updated = sqlx::query(
        "update courses set title = $2, slug = $3, field = $4::course_field, level = $5::course_level, summary = $6,
                outcomes = $7, audience = $8, prerequisites = $9, hours = $10, price_vnd = $11, validity_months = $12,
                listed_at = case when $13 then coalesce(listed_at, now()) end, row_version = row_version + 1
         where id = $1",
    )
    .bind(course_id)
    .bind(&new.title)
    .bind(&new.slug)
    .bind(&new.field)
    .bind(&new.level)
    .bind(&new.summary)
    .bind(&new.outcomes)
    .bind(&new.audience)
    .bind(&new.prerequisites)
    .bind(new.hours)
    .bind(new.price_vnd)
    .bind(new.validity_months)
    .bind(new.listed)
    .execute(&mut *tx)
    .await;
    if let Err(e) = updated {
        let taken = e.as_database_error().is_some_and(|d| d.constraint() == Some("courses_slug_key"));
        return Err(if taken { SLUG_TAKEN } else { e.into() });
    }
    let detail = json!({ "listed": new.listed, "priceVnd": new.price_vnd });
    audit::record(&mut tx, Some(actor), None, "course.listing_saved", "course", &course_id.to_string(), detail).await?;
    let saved = view(&mut tx, actor, course_id).await?;
    tx.commit().await?;
    Ok(saved)
}
