//! Học bài tự soạn. Mọi câu đều lọc theo người học của ghi danh; đáp án không rời khỏi đây trước khi trả lời.
use lms_domain::play::{self, Outcome, Question};
use serde_json::{Map, Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, audit, evidence, video};

#[derive(sqlx::FromRow)]
pub(crate) struct Lesson {
    title: String,
    chapter: String,
    minutes: Option<i32>,
    blocks: Option<Value>,
    cancelled: bool,
    lapsed: bool,
}

/// Cách khóa ghi danh: người ghi tiến độ giữ khóa chia sẻ, hoàn thành bài giữ khóa đủ để ghi bằng chứng.
#[derive(Clone, Copy)]
pub(crate) enum Lock {
    Share,
    Update,
}

/// Bài của đúng phiên bản lớp mà `user_id` đang ghi danh. Chuyển lớp và rút đợi hết transaction.
pub(crate) async fn lesson(
    db: &mut PgConnection,
    user_id: Uuid,
    enrollment_id: Uuid,
    lesson_id: Uuid,
    lock: Lock,
) -> Result<(Lesson, Vec<Value>), StoreError> {
    macro_rules! query {
        ($lock:literal) => {
            concat!(
                "select l.title, l.chapter, l.minutes, l.blocks, c.cancelled_at is not null as cancelled,
                        coalesce(e.expires_at < now(), false) as lapsed
                 from enrollments e join classes c on c.id = e.class_id join lessons l on l.version_id = c.version_id
                 where e.id = $2 and e.user_id = $1 and l.id = $3 and e.withdrawn_at is null ",
                $lock
            )
        };
    }
    let sql = match lock {
        Lock::Share => query!("for share of e"),
        Lock::Update => query!("for no key update of e"),
    };
    let mut found: Lesson = sqlx::query_as(sql)
        .bind(user_id)
        .bind(enrollment_id)
        .bind(lesson_id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)?;
    if found.cancelled {
        return Err(StoreError::ClassCancelled);
    }
    if found.lapsed {
        return Err(StoreError::EnrollmentExpired);
    }
    // Bài SCORM đi đường `/scorm`.
    let Some(Value::Array(blocks)) = found.blocks.take() else { return Err(StoreError::Conflict) };
    Ok((found, blocks))
}

/// Tạo dòng tiến độ nếu chưa có rồi khóa lại.
async fn progress(
    db: &mut PgConnection,
    enrollment_id: Uuid,
    lesson_id: Uuid,
) -> Result<(Value, Option<String>, Option<String>), StoreError> {
    sqlx::query("insert into lesson_progress (enrollment_id, lesson_id) values ($1, $2) on conflict do nothing")
        .bind(enrollment_id)
        .bind(lesson_id)
        .execute(&mut *db)
        .await?;
    Ok(sqlx::query_as(concat!(
        "select answers, last_block, ",
        utc!("completed_at"),
        " from lesson_progress where enrollment_id = $1 and lesson_id = $2 for update"
    ))
    .bind(enrollment_id)
    .bind(lesson_id)
    .fetch_one(db)
    .await?)
}

/// Câu trả lời đã lưu: (lựa chọn, đúng, số lần thử).
fn saved(answers: &Value, block_id: &str) -> Option<(Vec<String>, bool, u32)> {
    let entry = answers.get(block_id)?;
    let choice = entry["choice"].as_array()?.iter().filter_map(|v| v.as_str().map(str::to_owned)).collect();
    Some((choice, entry["correct"].as_bool()?, u32::try_from(entry["tries"].as_u64()?).ok()?))
}

fn result(question: &Question, answers: &Value) -> Option<Outcome> {
    saved(answers, &question.id).map(|(choice, correct, tries)| question.outcome(choice, correct, tries))
}

/// `LearnerLesson`; mỗi tệp còn `prefix` để `api` ký liên kết. Mở lần đầu ghi nhận bắt đầu học.
pub async fn open(pool: &PgPool, user_id: Uuid, enrollment_id: Uuid, lesson_id: Uuid) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (lesson, blocks) = lesson(&mut tx, user_id, enrollment_id, lesson_id, Lock::Share).await?;
    let (answers, last_block, completed_at) = progress(&mut tx, enrollment_id, lesson_id).await?;
    let assets: Value = sqlx::query_scalar(
        "select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'fileName', a.file_name,
                  'mime', a.mime, 'bytes', a.bytes, 'prefix', a.storage_prefix) order by a.file_name, a.id), '[]'::jsonb)
         from lesson_assets la join assets a on a.id = la.asset_id where la.lesson_id = $1",
    )
    .bind(lesson_id)
    .fetch_one(&mut *tx)
    .await?;
    let videos = video::of_lesson(&mut tx, enrollment_id, lesson_id, &blocks).await?;
    tx.commit().await?;
    let results: Map<String, Value> = blocks
        .iter()
        .flat_map(play::questions)
        .filter_map(|q| result(&q, &answers).map(|r| (q.id.clone(), json!(r))))
        .collect();
    let shown: Vec<Value> = blocks.iter().filter_map(play::public).collect();
    Ok(json!({
        "id": lesson_id, "title": lesson.title, "chapter": lesson.chapter, "minutes": lesson.minutes,
        "blocks": shown, "assets": assets, "lastBlock": last_block, "answers": results, "completedAt": completed_at,
        "videos": videos,
    }))
}

fn has_block(blocks: &[Value], block_id: &str) -> bool {
    blocks.iter().any(|b| b["id"].as_str() == Some(block_id))
}

pub async fn save_position(
    pool: &PgPool,
    user_id: Uuid,
    enrollment_id: Uuid,
    lesson_id: Uuid,
    block_id: &str,
) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let (_, blocks) = lesson(&mut tx, user_id, enrollment_id, lesson_id, Lock::Share).await?;
    if !has_block(&blocks, block_id) {
        return Err(StoreError::Invalid { field: "blockId", message: "Bài không có khối này." });
    }
    progress(&mut tx, enrollment_id, lesson_id).await?;
    sqlx::query(
        "update lesson_progress set last_block = $3, updated_at = now() where enrollment_id = $1 and lesson_id = $2",
    )
    .bind(enrollment_id)
    .bind(lesson_id)
    .bind(block_id)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}

/// Chấm một câu. Đã đúng rồi thì trả kết quả cũ. Không đụng `completed_at`.
pub async fn answer(
    pool: &PgPool,
    user_id: Uuid,
    enrollment_id: Uuid,
    lesson_id: Uuid,
    block_id: &str,
    choice: &[String],
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let (_, blocks) = lesson(&mut tx, user_id, enrollment_id, lesson_id, Lock::Share).await?;
    let question = blocks
        .iter()
        .flat_map(play::questions)
        .find(|q| q.id == block_id)
        .ok_or(StoreError::Invalid { field: "blockId", message: "Bài không có câu này." })?;
    let (answers, ..) = progress(&mut tx, enrollment_id, lesson_id).await?;
    let before = saved(&answers, block_id);
    if let Some((old, true, tries)) = &before {
        return Ok(json!(question.outcome(old.clone(), true, *tries)));
    }
    let correct = question
        .judge(choice)
        .ok_or(StoreError::Invalid { field: "choice", message: "Lựa chọn không hợp lệ." })?;
    let tries = before.map_or(0, |(_, _, tries)| tries).saturating_add(1);
    sqlx::query(
        "update lesson_progress set answers = answers || jsonb_build_object($3::text, $4::jsonb), updated_at = now()
         where enrollment_id = $1 and lesson_id = $2",
    )
    .bind(enrollment_id)
    .bind(lesson_id)
    .bind(block_id)
    .bind(json!({ "choice": choice, "correct": correct, "tries": tries }))
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(json!(question.outcome(choice.to_vec(), correct, tries)))
}

/// Trả `completedAt`. Mọi câu đã trả lời, câu `mustPass` đã đúng; rồi tính lại điều kiện bài học.
pub async fn complete(
    pool: &PgPool,
    user_id: Uuid,
    enrollment_id: Uuid,
    lesson_id: Uuid,
) -> Result<String, StoreError> {
    let mut tx = pool.begin().await?;
    let (_, blocks) = lesson(&mut tx, user_id, enrollment_id, lesson_id, Lock::Update).await?;
    let (answers, _, completed_at) = progress(&mut tx, enrollment_id, lesson_id).await?;
    if let Some(at) = completed_at {
        return Ok(at);
    }
    let mut unfinished: Vec<(String, &'static str)> = blocks
        .iter()
        .flat_map(play::questions)
        .filter_map(|q| match saved(&answers, &q.id) {
            None => Some((q.id, "Cần trả lời câu này.")),
            Some((_, false, _)) if q.must_pass => Some((q.id, "Cần trả lời đúng câu này.")),
            Some(_) => None,
        })
        .collect();
    unfinished.extend(video::short_of(&mut tx, enrollment_id, lesson_id, &blocks).await?);
    if !unfinished.is_empty() {
        return Err(StoreError::Unfinished(unfinished));
    }
    let at: String = sqlx::query_scalar(concat!(
        "update lesson_progress set completed_at = now(), updated_at = now()
         where enrollment_id = $1 and lesson_id = $2 returning ",
        utc!("completed_at")
    ))
    .bind(enrollment_id)
    .bind(lesson_id)
    .fetch_one(&mut *tx)
    .await?;
    evidence::from_lessons(&mut tx, enrollment_id).await?;
    let detail = json!({ "lessonId": lesson_id });
    let id = enrollment_id.to_string();
    audit::record(&mut tx, Some(user_id), None, "lesson.completed", "enrollment", &id, detail).await?;
    tx.commit().await?;
    Ok(at)
}
