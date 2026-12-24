//! Bài thi trong bản nháp. Quyền đọc và sửa như bài học.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, audit, authoring};

/// Đã qua kiểm ở `api`: mã câu không trùng.
pub struct ExamInput {
    pub title: String,
    pub duration_minutes: i32,
    pub pass_percent: i32,
    pub max_attempts: i32,
    /// (mã câu, điểm) theo thứ tự trong đề.
    pub questions: Vec<(Uuid, i32)>,
    /// `None` là giữ như cũ.
    pub draws: Option<Vec<Draw>>,
}

pub struct Draw {
    pub topic: String,
    pub difficulty: Option<i32>,
    pub count: i32,
    pub points: i32,
}

/// `ExamDraft`.
async fn view(db: &mut PgConnection, exam_id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!(
        "select jsonb_build_object('id', x.id, 'versionId', x.version_id, 'rowVersion', x.row_version,
           'title', x.title, 'durationMinutes', x.duration_minutes, 'passPercent', x.pass_percent,
           'maxAttempts', x.max_attempts,
           'questions', (select coalesce(jsonb_agg(",
        bank_question!(),
        " || jsonb_build_object('points', eq.points) order by eq.position), '[]'::jsonb)
                         from exam_questions eq join questions q on q.id = eq.question_id where eq.exam_id = x.id),
           'draws', (select coalesce(jsonb_agg(jsonb_build_object('topic', d.topic, 'difficulty', d.difficulty,
                        'count', d.count, 'points', d.points,
                        'available', (select count(*) from questions q
                             join course_versions v on v.course_id = q.course_id
                             where v.id = x.version_id and q.topic = d.topic and q.retired_at is null
                               and (d.difficulty is null or q.difficulty = d.difficulty)
                               and not exists (select 1 from exam_questions f
                                               where f.exam_id = x.id and f.question_id = q.id)))
                        order by d.position), '[]'::jsonb)
                     from exam_draws d where d.exam_id = x.id))
         from exams x where x.id = $1"
    ))
    .bind(exam_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

pub async fn get(pool: &PgPool, actor: Uuid, exam_id: Uuid) -> Result<Value, StoreError> {
    let mut db = pool.acquire().await?;
    let version_id = authoring::version_of_exam(&mut db, exam_id).await?;
    authoring::read(&mut db, actor, version_id).await?;
    view(&mut db, exam_id).await
}

/// Thay danh sách câu. Câu phải cùng khóa, chưa ngừng dùng.
async fn set_questions(
    db: &mut PgConnection,
    course_id: Uuid,
    exam_id: Uuid,
    questions: &[(Uuid, i32)],
) -> Result<(), StoreError> {
    let (ids, points): (Vec<Uuid>, Vec<i32>) = questions.iter().copied().unzip();
    let held: Vec<Uuid> = sqlx::query_scalar(
        "select id from questions where course_id = $1 and id = any($2) and retired_at is null order by id for share",
    )
    .bind(course_id)
    .bind(&ids)
    .fetch_all(&mut *db)
    .await?;
    if held.len() != ids.len() {
        let message = "Có câu không thuộc khóa này hoặc đã ngừng dùng.";
        return Err(StoreError::Invalid { field: "questions", message });
    }
    sqlx::query("delete from exam_questions where exam_id = $1").bind(exam_id).execute(&mut *db).await?;
    sqlx::query(
        "insert into exam_questions (exam_id, question_id, position, points)
         select $1, n.id, n.position, n.points
         from unnest($2::uuid[], $3::int[]) with ordinality as n(id, points, position)",
    )
    .bind(exam_id)
    .bind(&ids)
    .bind(&points)
    .execute(db)
    .await?;
    Ok(())
}

async fn set_draws(db: &mut PgConnection, exam_id: Uuid, draws: Option<&[Draw]>) -> Result<(), StoreError> {
    let Some(draws) = draws else { return Ok(()) };
    sqlx::query("delete from exam_draws where exam_id = $1").bind(exam_id).execute(&mut *db).await?;
    for (position, draw) in (1_i32..).zip(draws) {
        sqlx::query(
            "insert into exam_draws (exam_id, position, topic, difficulty, count, points) values ($1, $2, $3, $4, $5, $6)",
        )
        .bind(exam_id)
        .bind(position)
        .bind(&draw.topic)
        .bind(draw.difficulty)
        .bind(draw.count)
        .bind(draw.points)
        .execute(&mut *db)
        .await?;
    }
    Ok(())
}

async fn record(db: &mut PgConnection, actor: Uuid, action: &str, id: Uuid, version_id: Uuid) -> Result<(), StoreError> {
    let detail = json!({ "versionId": version_id });
    audit::record(db, Some(actor), None, action, "exam", &id.to_string(), detail).await
}

pub async fn add(pool: &PgPool, actor: Uuid, version_id: Uuid, new: &ExamInput) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let version = authoring::editable(&mut tx, actor, version_id).await?;
    let id: Uuid = sqlx::query_scalar(
        "insert into exams (version_id, title, duration_minutes, pass_percent, max_attempts)
         values ($1, $2, $3, $4, $5) returning id",
    )
    .bind(version_id)
    .bind(&new.title)
    .bind(new.duration_minutes)
    .bind(new.pass_percent)
    .bind(new.max_attempts)
    .fetch_one(&mut *tx)
    .await?;
    set_questions(&mut tx, version.course_id, id, &new.questions).await?;
    set_draws(&mut tx, id, new.draws.as_deref()).await?;
    record(&mut tx, actor, "exam.added", id, version_id).await?;
    let view = view(&mut tx, id).await?;
    tx.commit().await?;
    Ok(view)
}

pub async fn save(
    pool: &PgPool,
    actor: Uuid,
    exam_id: Uuid,
    row_version: i32,
    new: &ExamInput,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let version = authoring::editable_exam(&mut tx, actor, exam_id).await?;
    let updated = sqlx::query(
        "update exams set title = $3, duration_minutes = $4, pass_percent = $5, max_attempts = $6,
                row_version = row_version + 1
         where id = $1 and row_version = $2",
    )
    .bind(exam_id)
    .bind(row_version)
    .bind(&new.title)
    .bind(new.duration_minutes)
    .bind(new.pass_percent)
    .bind(new.max_attempts)
    .execute(&mut *tx)
    .await?;
    if updated.rows_affected() == 0 {
        return Err(StoreError::Conflict);
    }
    set_questions(&mut tx, version.course_id, exam_id, &new.questions).await?;
    set_draws(&mut tx, exam_id, new.draws.as_deref()).await?;
    record(&mut tx, actor, "exam.saved", exam_id, version.id).await?;
    let view = view(&mut tx, exam_id).await?;
    tx.commit().await?;
    Ok(view)
}

/// Đang có điều kiện trỏ tới thì `Conflict`.
pub async fn delete(pool: &PgPool, actor: Uuid, exam_id: Uuid) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let version = authoring::editable_exam(&mut tx, actor, exam_id).await?;
    let used: bool = sqlx::query_scalar(
        "select exists (select 1 from criteria where version_id = $1 and config->>'examId' = $2::uuid::text)",
    )
    .bind(version.id)
    .bind(exam_id)
    .fetch_one(&mut *tx)
    .await?;
    if used {
        return Err(StoreError::InUse);
    }
    sqlx::query("delete from exams where id = $1").bind(exam_id).execute(&mut *tx).await?;
    record(&mut tx, actor, "exam.deleted", exam_id, version.id).await?;
    tx.commit().await?;
    Ok(())
}
