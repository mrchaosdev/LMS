//! Khóa tiên quyết và ô tìm khóa để chọn.
use serde_json::{Value, json};
use sqlx::PgPool;
use uuid::Uuid;

use crate::{Paging, StoreError, audit, path, workspace};

/// Mọi vai trò nội bộ; người khác nhận `Forbidden`.
pub async fn search_courses(pool: &PgPool, actor: Uuid, term: &str, page: Paging) -> Result<Value, StoreError> {
    path::require_internal(&mut *pool.acquire().await?, actor).await?;
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select c.id, c.code, c.title from courses c where ",
            contains_text!("c.code || ' ' || c.title", "$1")
        ),
        "title, id",
        "jsonb_build_object('id', f.id, 'code', f.code, 'title', f.title)",
        "$2",
        "$3"
    ))
    .bind(term)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// Thay cả danh sách. `courses` không trùng nhau. Tạo thành vòng thì trigger trả LM019.
pub async fn save(pool: &PgPool, actor: Uuid, course_id: Uuid, courses: &[Uuid]) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    sqlx::query_scalar::<_, Uuid>(concat!("select c.id from courses c where c.id = $2 and ", manages!(), " for no key update"))
        .bind(actor)
        .bind(course_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(StoreError::NotFound)?;
    let invalid = |message| StoreError::Invalid { field: "courseIds", message };
    if courses.contains(&course_id) {
        return Err(invalid("Khóa không thể là điều kiện của chính nó."));
    }
    let found: i64 = sqlx::query_scalar("select count(*) from courses where id = any($1)")
        .bind(courses)
        .fetch_one(&mut *tx)
        .await?;
    if usize::try_from(found) != Ok(courses.len()) {
        return Err(invalid("Có khóa không tồn tại."));
    }
    sqlx::query("delete from course_requirements where course_id = $1").bind(course_id).execute(&mut *tx).await?;
    sqlx::query("insert into course_requirements (course_id, requires_id) select $1, x from unnest($2::uuid[]) x")
        .bind(course_id)
        .bind(courses)
        .execute(&mut *tx)
        .await?;
    let detail = json!({ "courseIds": courses });
    audit::record(&mut tx, Some(actor), None, "course.requirements_saved", "course", &course_id.to_string(), detail)
        .await?;
    let view = workspace::view(&mut tx, actor, course_id).await?;
    tx.commit().await?;
    Ok(view)
}
