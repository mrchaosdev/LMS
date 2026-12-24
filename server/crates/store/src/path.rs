//! Lộ trình học: danh sách, tạo, sửa và ngừng giao.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, audit};

/// Vai trò nội bộ (không tính học viên và đại diện doanh nghiệp). Người khác nhận `Forbidden`.
pub(crate) async fn require_internal(db: &mut PgConnection, actor: Uuid) -> Result<(), StoreError> {
    let allowed: bool = sqlx::query_scalar(
        "select exists (select 1 from memberships where user_id = $1 and organization_id is null
                        and role in ('instructor', 'coordinator', 'course_owner', 'finance', 'admin'))",
    )
    .bind(actor)
    .fetch_one(db)
    .await?;
    allowed.then_some(()).ok_or(StoreError::Forbidden)
}

async fn can_edit(db: &mut PgConnection, actor: Uuid) -> Result<bool, StoreError> {
    Ok(sqlx::query_scalar(
        "select exists (select 1 from memberships where user_id = $1 and organization_id is null
                        and role in ('coordinator', 'admin'))",
    )
    .bind(actor)
    .fetch_one(db)
    .await?)
}

/// Điều phối viên và quản trị. Người khác nhận `Forbidden`.
pub(crate) async fn require_editor(db: &mut PgConnection, actor: Uuid) -> Result<(), StoreError> {
    can_edit(db, actor).await?.then_some(()).ok_or(StoreError::Forbidden)
}

/// `retired`: chỉ lộ trình đã ngừng; `false` là chỉ lộ trình đang giao.
pub async fn list(pool: &PgPool, actor: Uuid, term: &str, retired: bool, page: Paging) -> Result<Value, StoreError> {
    require_internal(&mut *pool.acquire().await?, actor).await?;
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select p.id, p.code, p.title, p.retired_at is not null as retired from learning_paths p
             where (p.retired_at is not null) = $2 and ",
            contains_text!("p.code || ' ' || p.title", "$1")
        ),
        "title, id",
        "jsonb_build_object('id', f.id, 'code', f.code, 'title', f.title, 'retired', f.retired,
           'courses', (select count(*) from path_courses pc where pc.path_id = f.id),
           'learners', (select count(*) from path_learners pl where pl.path_id = f.id and pl.removed_at is null))",
        "$3",
        "$4"
    ))
    .bind(term)
    .bind(retired)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// `PathDetail`.
async fn view(db: &mut PgConnection, actor: Uuid, path_id: Uuid) -> Result<Value, StoreError> {
    let editable = can_edit(&mut *db, actor).await?;
    let mut view: Value = sqlx::query_scalar(
        "select jsonb_build_object('id', p.id, 'rowVersion', p.row_version, 'code', p.code, 'title', p.title,
           'summary', p.summary, 'retired', p.retired_at is not null,
           'learners', (select count(*) from path_learners pl where pl.path_id = p.id and pl.removed_at is null),
           'courses', (select coalesce(jsonb_agg(jsonb_build_object('courseId', c.id, 'code', c.code,
                          'title', c.title, 'required', pc.required) order by pc.position), '[]'::jsonb)
                       from path_courses pc join courses c on c.id = pc.course_id where pc.path_id = p.id))
         from learning_paths p where p.id = $1",
    )
    .bind(path_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)?;
    view["canEdit"] = editable.into();
    Ok(view)
}

pub async fn get(pool: &PgPool, actor: Uuid, path_id: Uuid) -> Result<Value, StoreError> {
    let mut db = pool.acquire().await?;
    require_internal(&mut db, actor).await?;
    view(&mut db, actor, path_id).await
}

/// Đã qua kiểm ở `api`: `courses` là (mã khóa, bắt buộc) theo thứ tự học, không trùng khóa.
pub struct PathData {
    pub code: String,
    pub title: String,
    pub summary: String,
    pub courses: Vec<(Uuid, bool)>,
}

/// Trùng mã lộ trình là `Conflict`.
fn duplicate_code(e: sqlx::Error) -> StoreError {
    match e.as_database_error().and_then(|d| d.constraint()) {
        Some("learning_paths_code_key") => StoreError::Conflict,
        _ => e.into(),
    }
}

async fn put_courses(db: &mut PgConnection, path_id: Uuid, courses: &[(Uuid, bool)]) -> Result<(), StoreError> {
    let (ids, required): (Vec<Uuid>, Vec<bool>) = courses.iter().copied().unzip();
    let found: i64 = sqlx::query_scalar("select count(*) from courses where id = any($1)")
        .bind(&ids)
        .fetch_one(&mut *db)
        .await?;
    if usize::try_from(found) != Ok(ids.len()) {
        return Err(StoreError::Invalid { field: "courses", message: "Có khóa không tồn tại." });
    }
    sqlx::query("delete from path_courses where path_id = $1").bind(path_id).execute(&mut *db).await?;
    sqlx::query(
        "insert into path_courses (path_id, course_id, position, required)
         select $1, n.course, n.position, n.required
         from unnest($2::uuid[], $3::bool[]) with ordinality as n(course, required, position)",
    )
    .bind(path_id)
    .bind(ids)
    .bind(required)
    .execute(db)
    .await?;
    Ok(())
}

pub async fn create(pool: &PgPool, actor: Uuid, data: &PathData) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_editor(&mut tx, actor).await?;
    let id: Uuid = sqlx::query_scalar(
        "insert into learning_paths (code, title, summary, created_by) values ($1, $2, $3, $4) returning id",
    )
    .bind(&data.code)
    .bind(&data.title)
    .bind(&data.summary)
    .bind(actor)
    .fetch_one(&mut *tx)
    .await
    .map_err(duplicate_code)?;
    put_courses(&mut tx, id, &data.courses).await?;
    audit::record(&mut tx, Some(actor), None, "path.created", "learning_path", &id.to_string(), json!({})).await?;
    let view = view(&mut tx, actor, id).await?;
    tx.commit().await?;
    Ok(view)
}

pub async fn save(
    pool: &PgPool,
    actor: Uuid,
    path_id: Uuid,
    row_version: i32,
    data: &PathData,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_editor(&mut tx, actor).await?;
    let held: i32 = sqlx::query_scalar("select row_version from learning_paths where id = $1 for update")
        .bind(path_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(StoreError::NotFound)?;
    if held != row_version {
        return Err(StoreError::Conflict);
    }
    sqlx::query("update learning_paths set code = $2, title = $3, summary = $4, row_version = row_version + 1 where id = $1")
        .bind(path_id)
        .bind(&data.code)
        .bind(&data.title)
        .bind(&data.summary)
        .execute(&mut *tx)
        .await
        .map_err(duplicate_code)?;
    put_courses(&mut tx, path_id, &data.courses).await?;
    audit::record(&mut tx, Some(actor), None, "path.saved", "learning_path", &path_id.to_string(), json!({})).await?;
    let view = view(&mut tx, actor, path_id).await?;
    tx.commit().await?;
    Ok(view)
}

pub async fn retire(pool: &PgPool, actor: Uuid, path_id: Uuid, retired: bool) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    require_editor(&mut tx, actor).await?;
    let changed = sqlx::query(
        "update learning_paths set retired_at = case when $2 then now() end, row_version = row_version + 1
         where id = $1 and (retired_at is not null) <> $2",
    )
    .bind(path_id)
    .bind(retired)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if changed > 0 {
        let detail = json!({ "retired": retired });
        audit::record(&mut tx, Some(actor), None, "path.retired", "learning_path", &path_id.to_string(), detail).await?;
    }
    let view = view(&mut tx, actor, path_id).await?;
    tx.commit().await?;
    Ok(view)
}
