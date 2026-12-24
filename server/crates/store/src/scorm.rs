//! Gói SCORM và trạng thái học. Điểm của gói chỉ là điểm luyện tập.
use sqlx::PgPool;
use uuid::Uuid;

use crate::{StoreError, evidence};

pub struct NewPackage<'a> {
    pub sha256: &'a [u8],
    pub title: &'a str,
    pub storage_prefix: &'a str,
    pub launch_href: &'a str,
    pub unpacked_bytes: i64,
}

#[derive(sqlx::FromRow)]
pub struct Package {
    pub id: Uuid,
    pub title: String,
}

#[derive(sqlx::FromRow)]
pub struct Launch {
    pub storage_prefix: String,
    pub launch_href: String,
    lapsed: bool,
}

#[derive(sqlx::FromRow)]
pub struct State {
    pub sequence: i64,
    pub lesson_status: String,
    pub lesson_location: String,
    pub suspend_data: String,
    pub practice_score: Option<f64>,
    pub total_seconds: i32,
}

pub async fn can_import(pool: &PgPool, user_id: Uuid) -> Result<bool, StoreError> {
    Ok(sqlx::query_scalar("select exists (select 1 from memberships where user_id = $1 and role = 'course_owner')")
        .bind(user_id)
        .fetch_one(pool)
        .await?)
}

pub async fn package_by_hash(pool: &PgPool, sha256: &[u8]) -> Result<Option<Package>, StoreError> {
    Ok(sqlx::query_as("select id, title from scorm_packages where sha256 = $1").bind(sha256).fetch_optional(pool).await?)
}

/// `None` khi một lần nhập khác của cùng gói đã xong trước.
pub async fn add_package(pool: &PgPool, user_id: Uuid, p: &NewPackage<'_>) -> Result<Option<Package>, StoreError> {
    Ok(sqlx::query_as(
        "insert into scorm_packages (sha256, title, storage_prefix, launch_href, unpacked_bytes, uploaded_by)
         values ($1, $2, $3, $4, $5, $6)
         on conflict (sha256) do nothing
         returning id, title",
    )
    .bind(p.sha256)
    .bind(p.title)
    .bind(p.storage_prefix)
    .bind(p.launch_href)
    .bind(p.unpacked_bytes)
    .bind(user_id)
    .fetch_optional(pool)
    .await?)
}

/// Bài SCORM thuộc đúng phiên bản của lớp mà `user_id` ghi danh.
pub async fn launch(pool: &PgPool, user_id: Uuid, enrollment_id: Uuid, lesson_id: Uuid) -> Result<(Launch, Option<State>), StoreError> {
    let launch: Launch = sqlx::query_as(
        "select p.storage_prefix, p.launch_href, coalesce(e.expires_at < now(), false) as lapsed
         from enrollments e
         join classes c on c.id = e.class_id
         join lessons l on l.version_id = c.version_id
         join scorm_packages p on p.id = l.scorm_package_id
         where e.id = $2 and e.user_id = $1 and l.id = $3 and e.withdrawn_at is null",
    )
    .bind(user_id)
    .bind(enrollment_id)
    .bind(lesson_id)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)?;
    if launch.lapsed {
        return Err(StoreError::EnrollmentExpired);
    }
    let state = sqlx::query_as(
        "select s.sequence, s.lesson_status, s.lesson_location, s.suspend_data,
                s.practice_score::float8 as practice_score, s.total_seconds
         from scorm_states s join enrollments e on e.id = s.enrollment_id
         where s.enrollment_id = $2 and s.lesson_id = $3 and e.user_id = $1",
    )
    .bind(user_id)
    .bind(enrollment_id)
    .bind(lesson_id)
    .fetch_optional(pool)
    .await?;
    Ok((launch, state))
}

/// Lưu khi `sequence` lớn hơn bản đang có. Trả (đã nhận, sequence đang có hiệu lực).
pub async fn save(pool: &PgPool, user_id: Uuid, enrollment_id: Uuid, lesson_id: Uuid, s: &State) -> Result<(bool, i64), StoreError> {
    let mut tx = pool.begin().await?;
    // Khóa ghi danh: bài vừa xong sẽ ghi bằng chứng, không chen với công bố.
    sqlx::query_scalar::<_, Uuid>("select id from enrollments where id = $2 and user_id = $1 for no key update")
        .bind(user_id)
        .bind(enrollment_id)
        .fetch_optional(&mut *tx)
        .await?
        .ok_or(StoreError::NotFound)?;
    let written: Option<i64> = sqlx::query_scalar(
        "insert into scorm_states (enrollment_id, lesson_id, sequence, lesson_status, lesson_location, suspend_data, practice_score, total_seconds)
         select e.id, l.id, $4, $5, $6, $7, $8::float8::numeric(5,2), $9
         from enrollments e
         join classes c on c.id = e.class_id
         join lessons l on l.version_id = c.version_id and l.scorm_package_id is not null
         where e.id = $2 and e.user_id = $1 and l.id = $3
         on conflict (enrollment_id, lesson_id) do update
           set sequence = excluded.sequence, lesson_status = excluded.lesson_status, lesson_location = excluded.lesson_location,
               suspend_data = excluded.suspend_data, practice_score = excluded.practice_score,
               total_seconds = excluded.total_seconds, updated_at = now()
           where excluded.sequence > scorm_states.sequence
         returning sequence",
    )
    .bind(user_id)
    .bind(enrollment_id)
    .bind(lesson_id)
    .bind(s.sequence)
    .bind(&s.lesson_status)
    .bind(&s.lesson_location)
    .bind(&s.suspend_data)
    .bind(s.practice_score)
    .bind(s.total_seconds)
    .fetch_optional(&mut *tx)
    .await?;
    if let Some(sequence) = written {
        if matches!(s.lesson_status.as_str(), "passed" | "completed") {
            evidence::from_lessons(&mut tx, enrollment_id).await?;
        }
        tx.commit().await?;
        return Ok((true, sequence));
    }
    let current = sqlx::query_scalar(
        "select s.sequence from scorm_states s join enrollments e on e.id = s.enrollment_id
         where s.enrollment_id = $2 and s.lesson_id = $3 and e.user_id = $1",
    )
    .bind(user_id)
    .bind(enrollment_id)
    .bind(lesson_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::NotFound)?;
    Ok((false, current))
}
