//! Quyền trên một phiên bản và khóa dòng trước khi đổi nội dung.
//! Đọc: quản trị, chủ khóa, hoặc người duyệt khi bản đang chờ duyệt. Sửa: quản trị hoặc chủ khóa.
use sqlx::PgConnection;
use uuid::Uuid;

use crate::StoreError;

/// Phiên bản kèm quyền của người gọi trên nó.
#[derive(sqlx::FromRow)]
pub(crate) struct Version {
    pub id: Uuid,
    pub course_id: Uuid,
    pub status: String,
    pub row_version: i32,
    pub submitted_by: Option<Uuid>,
    pub manages: bool,
    pub admin: bool,
    pub reviewer: bool,
}

impl Version {
    pub fn is_draft(&self) -> bool {
        self.status == "draft"
    }
}

/// `$1` người gọi, `$2` phiên bản. Không đọc được thì không có dòng nào.
macro_rules! readable {
    () => {
        concat!(
            "select v.id, v.course_id, v.status::text as status, v.row_version, v.submitted_by, ",
            manages!(),
            " as manages, ",
            is_admin!(),
            " as admin, ",
            reviews_course!(),
            " as reviewer
             from course_versions v join courses c on c.id = v.course_id
             where v.id = $2 and (",
            manages!(),
            " or (v.status = 'in_review' and ",
            reviews_course!(),
            "))"
        )
    };
}

pub(crate) async fn read(db: &mut PgConnection, actor: Uuid, version_id: Uuid) -> Result<Version, StoreError> {
    sqlx::query_as(readable!()).bind(actor).bind(version_id).fetch_optional(db).await?.ok_or(StoreError::NotFound)
}

/// Như `read`, khóa dòng phiên bản tới hết transaction để lưu, gửi duyệt và xuất bản không chen nhau.
pub(crate) async fn lock(db: &mut PgConnection, actor: Uuid, version_id: Uuid) -> Result<Version, StoreError> {
    sqlx::query_as(concat!(readable!(), " for update of v"))
        .bind(actor)
        .bind(version_id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)
}

/// Khóa bản nháp để sửa nội dung.
pub(crate) async fn editable(db: &mut PgConnection, actor: Uuid, version_id: Uuid) -> Result<Version, StoreError> {
    let version = lock(db, actor, version_id).await?;
    if !version.manages {
        return Err(StoreError::NotFound);
    }
    if !version.is_draft() {
        return Err(StoreError::VersionLocked);
    }
    Ok(version)
}

pub(crate) async fn version_of_lesson(db: &mut PgConnection, lesson_id: Uuid) -> Result<Uuid, StoreError> {
    sqlx::query_scalar("select version_id from lessons where id = $1")
        .bind(lesson_id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)
}

/// Khóa bản nháp chứa bài. Bài bị xóa trong lúc chờ khóa thì `NotFound`.
pub(crate) async fn editable_lesson(db: &mut PgConnection, actor: Uuid, lesson_id: Uuid) -> Result<Version, StoreError> {
    let version_id = version_of_lesson(&mut *db, lesson_id).await?;
    let version = editable(&mut *db, actor, version_id).await?;
    version_of_lesson(db, lesson_id).await?;
    Ok(version)
}

pub(crate) async fn version_of_exam(db: &mut PgConnection, exam_id: Uuid) -> Result<Uuid, StoreError> {
    sqlx::query_scalar("select version_id from exams where id = $1")
        .bind(exam_id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)
}

/// Như `editable_lesson` cho bài thi.
pub(crate) async fn editable_exam(db: &mut PgConnection, actor: Uuid, exam_id: Uuid) -> Result<Version, StoreError> {
    let version_id = version_of_exam(&mut *db, exam_id).await?;
    let version = editable(&mut *db, actor, version_id).await?;
    version_of_exam(db, exam_id).await?;
    Ok(version)
}

/// Khóa học người gọi quản lý; không thì `NotFound`.
pub(crate) async fn require_course(db: &mut PgConnection, actor: Uuid, course_id: Uuid) -> Result<(), StoreError> {
    sqlx::query_scalar::<_, Uuid>(concat!("select c.id from courses c where c.id = $2 and ", manages!()))
        .bind(actor)
        .bind(course_id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)?;
    Ok(())
}

/// Mục lục hoặc điều kiện đã đổi.
pub(crate) async fn touch(db: &mut PgConnection, version_id: Uuid) -> Result<(), StoreError> {
    sqlx::query("update course_versions set row_version = row_version + 1 where id = $1")
        .bind(version_id)
        .execute(db)
        .await?;
    Ok(())
}
