//! Bài trong bản nháp: thêm, đọc, lưu, bỏ, chép.
use lms_domain::blocks::AssetRef;
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, audit, authoring};

const MAX_LESSONS: i64 = 300;

/// `LessonDraft`. `scorm` còn `prefix`, `launchHref` và mỗi tệp còn `prefix` để `api` ký liên kết.
async fn view(db: &mut PgConnection, lesson_id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!(
        "select jsonb_build_object('id', l.id, 'versionId', l.version_id, 'rowVersion', l.row_version,
           'chapter', l.chapter, 'title', l.title, 'required', l.required, 'minutes', l.minutes, 'blocks', l.blocks,
           'scorm', (select jsonb_build_object('packageId', p.id, 'title', p.title, 'prefix', p.storage_prefix,
                       'launchHref', p.launch_href) from scorm_packages p where p.id = l.scorm_package_id),
           'assets', (select coalesce(jsonb_agg(",
        asset_json!(),
        " order by a.file_name, a.id), '[]'::jsonb)
                      from lesson_assets la join assets a on a.id = la.asset_id where la.lesson_id = l.id))
         from lessons l where l.id = $1"
    ))
    .bind(lesson_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

pub async fn get(pool: &PgPool, actor: Uuid, lesson_id: Uuid) -> Result<Value, StoreError> {
    let mut db = pool.acquire().await?;
    let version_id = authoring::version_of_lesson(&mut db, lesson_id).await?;
    authoring::read(&mut db, actor, version_id).await?;
    view(&mut db, lesson_id).await
}

/// Phiên bản chứa bài. Chưa kiểm quyền, chỉ dùng để gọi tiếp hàm có kiểm.
pub async fn version_of(pool: &PgPool, lesson_id: Uuid) -> Result<Uuid, StoreError> {
    authoring::version_of_lesson(&mut *pool.acquire().await?, lesson_id).await
}

/// Bài tự soạn kèm tệp để xuất gói, theo thứ tự trong bản. `lesson_id` rỗng là mọi bài của bản.
/// Chỉ chủ khóa và quản trị.
pub async fn for_export(
    pool: &PgPool,
    actor: Uuid,
    version_id: Uuid,
    lesson_id: Option<Uuid>,
) -> Result<Vec<Value>, StoreError> {
    let mut db = pool.acquire().await?;
    if !authoring::read(&mut db, actor, version_id).await?.manages {
        return Err(StoreError::NotFound);
    }
    let ids: Vec<Uuid> = sqlx::query_scalar(
        "select id from lessons where version_id = $1 and blocks is not null and ($2::uuid is null or id = $2)
         order by position",
    )
    .bind(version_id)
    .bind(lesson_id)
    .fetch_all(&mut *db)
    .await?;
    let mut drafts = Vec::with_capacity(ids.len());
    for id in ids {
        drafts.push(view(&mut db, id).await?);
    }
    Ok(drafts)
}

async fn require_room(db: &mut PgConnection, version_id: Uuid, field: &'static str) -> Result<(), StoreError> {
    let count: i64 = sqlx::query_scalar("select count(*) from lessons where version_id = $1")
        .bind(version_id)
        .fetch_one(db)
        .await?;
    if count >= MAX_LESSONS {
        return Err(StoreError::Invalid { field, message: "Mỗi bản tối đa 300 bài." });
    }
    Ok(())
}

async fn require_package(db: &mut PgConnection, package: Uuid) -> Result<(), StoreError> {
    let found: bool = sqlx::query_scalar("select exists (select 1 from scorm_packages where id = $1)")
        .bind(package)
        .fetch_one(db)
        .await?;
    let message = "Không có gói này.";
    found.then_some(()).ok_or(StoreError::Invalid { field: "scormPackageId", message })
}

/// Chừa một chỗ ngay sau vị trí `after`.
async fn make_room(db: &mut PgConnection, version_id: Uuid, after: i32) -> Result<(), StoreError> {
    sqlx::query("update lessons set position = position + 1 where version_id = $1 and position > $2")
        .bind(version_id)
        .bind(after)
        .execute(db)
        .await?;
    Ok(())
}

async fn recorded(
    db: &mut PgConnection,
    actor: Uuid,
    action: &str,
    version_id: Uuid,
    lesson_id: Uuid,
) -> Result<(), StoreError> {
    authoring::touch(&mut *db, version_id).await?;
    let detail = json!({ "versionId": version_id });
    audit::record(db, Some(actor), None, action, "lesson", &lesson_id.to_string(), detail).await
}

/// Thêm ở cuối chương; chương chưa có thì ở cuối bản. Không có gói thì là bài tự soạn trống.
pub async fn add(
    pool: &PgPool,
    actor: Uuid,
    version_id: Uuid,
    chapter: &str,
    title: &str,
    package: Option<Uuid>,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    authoring::editable(&mut tx, actor, version_id).await?;
    require_room(&mut tx, version_id, "title").await?;
    if let Some(package) = package {
        require_package(&mut tx, package).await?;
    }
    let after: i32 = sqlx::query_scalar(
        "select coalesce(max(position) filter (where chapter = $2), max(position), 0)
         from lessons where version_id = $1",
    )
    .bind(version_id)
    .bind(chapter)
    .fetch_one(&mut *tx)
    .await?;
    make_room(&mut tx, version_id, after).await?;
    let id: Uuid = sqlx::query_scalar(
        "insert into lessons (version_id, chapter, position, title, blocks, scorm_package_id)
         values ($1, $2, $3, $4, case when $5::uuid is null then '[]'::jsonb end, $5) returning id",
    )
    .bind(version_id)
    .bind(chapter)
    .bind(after + 1)
    .bind(title)
    .bind(package)
    .fetch_one(&mut *tx)
    .await?;
    recorded(&mut tx, actor, "lesson.added", version_id, id).await?;
    let view = view(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}

/// `blocks` đã qua `lms_domain::blocks::check`, `assets` là các tệp chúng trỏ tới.
pub struct Save {
    pub row_version: i32,
    pub title: String,
    pub required: bool,
    pub minutes: Option<i32>,
    pub blocks: Option<Vec<Value>>,
    pub assets: Vec<AssetRef>,
    pub package: Option<Uuid>,
}

/// Tệp phải của đúng khóa và đúng loại khối cần.
async fn link_assets(
    db: &mut PgConnection,
    course_id: Uuid,
    lesson_id: Uuid,
    assets: &[AssetRef],
) -> Result<(), StoreError> {
    let ids: Vec<Uuid> = assets.iter().map(|a| a.id).collect();
    let held: Vec<(Uuid, String)> =
        sqlx::query_as("select id, kind::text from assets where course_id = $1 and id = any($2)")
            .bind(course_id)
            .bind(&ids)
            .fetch_all(&mut *db)
            .await?;
    if let Some(bad) = assets.iter().find(|a| !held.iter().any(|(id, kind)| *id == a.id && kind == a.kind)) {
        let key = format!("blocks.{}.{}", bad.block, bad.field);
        return Err(StoreError::Field(key, "Tệp không có trong kho của khóa hoặc sai loại."));
    }
    sqlx::query("delete from lesson_assets where lesson_id = $1").bind(lesson_id).execute(&mut *db).await?;
    sqlx::query("insert into lesson_assets (lesson_id, asset_id) select $1, a from unnest($2::uuid[]) a group by a")
        .bind(lesson_id)
        .bind(&ids)
        .execute(db)
        .await?;
    Ok(())
}

/// Lưu thường xuyên nên không ghi nhật ký, không đổi `rowVersion` của bản.
pub async fn save(pool: &PgPool, actor: Uuid, lesson_id: Uuid, new: &Save) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let version = authoring::editable_lesson(&mut tx, actor, lesson_id).await?;
    let (row_version, scorm): (i32, bool) =
        sqlx::query_as("select row_version, scorm_package_id is not null from lessons where id = $1")
            .bind(lesson_id)
            .fetch_one(&mut *tx)
            .await?;
    if row_version != new.row_version {
        return Err(StoreError::Conflict);
    }
    let invalid = |field, message| Err(StoreError::Invalid { field, message });
    match (scorm, &new.blocks, new.package) {
        (true, Some(_), _) => return invalid("blocks", "Bài SCORM không nhận khối."),
        (false, None, _) => return invalid("blocks", "Bài tự soạn cần danh sách khối."),
        (false, _, Some(_)) => return invalid("scormPackageId", "Bài tự soạn không gắn gói."),
        _ => {}
    }
    if let Some(package) = new.package {
        require_package(&mut tx, package).await?;
    }
    link_assets(&mut tx, version.course_id, lesson_id, &new.assets).await?;
    sqlx::query(
        "update lessons set title = $2, required = $3, minutes = $4, blocks = $5,
                scorm_package_id = coalesce($6, scorm_package_id), row_version = row_version + 1
         where id = $1",
    )
    .bind(lesson_id)
    .bind(&new.title)
    .bind(new.required)
    .bind(new.minutes)
    .bind(new.blocks.as_ref().map(|b| Value::Array(b.clone())))
    .bind(new.package)
    .execute(&mut *tx)
    .await?;
    let view = view(&mut tx, lesson_id).await?;
    tx.commit().await?;
    Ok(view)
}

pub async fn delete(pool: &PgPool, actor: Uuid, lesson_id: Uuid) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let version = authoring::editable_lesson(&mut tx, actor, lesson_id).await?;
    sqlx::query("delete from lessons where id = $1").bind(lesson_id).execute(&mut *tx).await?;
    recorded(&mut tx, actor, "lesson.deleted", version.id, lesson_id).await?;
    tx.commit().await?;
    Ok(())
}

/// Bài mới ngay sau bài gốc, cùng nội dung và tệp, `lineage_id` riêng.
pub async fn copy(pool: &PgPool, actor: Uuid, lesson_id: Uuid) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let version = authoring::editable_lesson(&mut tx, actor, lesson_id).await?;
    // Hợp đồng không có lỗi 422 cho thao tác này.
    require_room(&mut tx, version.id, "lessons").await.map_err(|_| StoreError::Conflict)?;
    let position: i32 = sqlx::query_scalar("select position from lessons where id = $1")
        .bind(lesson_id)
        .fetch_one(&mut *tx)
        .await?;
    make_room(&mut tx, version.id, position).await?;
    let id: Uuid = sqlx::query_scalar(
        "insert into lessons (version_id, chapter, position, title, required, blocks, scorm_package_id, minutes)
         select version_id, chapter, position + 1, left(title, 190) || ' (bản sao)', required, blocks,
                scorm_package_id, minutes
         from lessons where id = $1 returning id",
    )
    .bind(lesson_id)
    .fetch_one(&mut *tx)
    .await?;
    sqlx::query("insert into lesson_assets (lesson_id, asset_id) select $2, asset_id from lesson_assets where lesson_id = $1")
        .bind(lesson_id)
        .bind(id)
        .execute(&mut *tx)
        .await?;
    recorded(&mut tx, actor, "lesson.copied", version.id, id).await?;
    let view = view(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}
