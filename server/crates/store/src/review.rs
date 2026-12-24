//! Kiểm chỗ thiếu, gửi duyệt, rút lại, duyệt, ngừng dùng.
use std::collections::HashSet;

use lms_domain::blocks;
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, audit, authoring, jobs, version, workspace};

fn problem(code: &str, lesson: Option<Uuid>, block: Option<String>, exam: Option<Uuid>) -> Value {
    json!({ "code": code, "lessonId": lesson, "blockId": block, "examId": exam, "assignmentId": null })
}

/// Danh sách `VersionProblem`; rỗng là gửi được.
async fn problems(db: &mut PgConnection, version_id: Uuid) -> Result<Vec<Value>, StoreError> {
    let mut found = Vec::new();
    let lessons: Vec<(Uuid, Option<Value>, Vec<Uuid>)> = sqlx::query_as(
        "select l.id, l.blocks, array(select a.asset_id from lesson_assets a where a.lesson_id = l.id)
         from lessons l where l.version_id = $1 order by l.position",
    )
    .bind(version_id)
    .fetch_all(&mut *db)
    .await?;
    if lessons.is_empty() {
        found.push(problem("no_lessons", None, None, None));
    }
    for (id, content, linked) in lessons {
        // Bài SCORM không có khối.
        let Some(Value::Array(content)) = content else { continue };
        if content.is_empty() {
            found.push(problem("lesson_empty", Some(id), None, None));
        }
        let linked: HashSet<Uuid> = linked.into_iter().collect();
        found.extend(blocks::gaps(&content, &linked).into_iter().map(|(code, block)| problem(code, Some(id), block, None)));
    }
    let exams: Vec<(Uuid, bool, bool, bool, bool)> = sqlx::query_as(
        "select x.id,
                not exists (select 1 from exam_questions q where q.exam_id = x.id)
                  and not exists (select 1 from exam_draws d where d.exam_id = x.id),
                not exists (select 1 from criteria c where c.version_id = x.version_id and c.kind = 'exam'
                            and c.config->>'examId' = x.id::text),
                exists (select 1 from exam_questions q join questions s on s.id = q.question_id
                        where q.exam_id = x.id and s.retired_at is not null),
                -- Mỗi chủ đề, và mỗi (chủ đề, độ khó), phải đủ câu cho tổng số cần rút.
                exists (select 1 from (
                          select d.topic, d.difficulty from exam_draws d where d.exam_id = x.id
                          union select d.topic, null from exam_draws d where d.exam_id = x.id) g
                        where (select coalesce(sum(d.count), 0) from exam_draws d
                               where d.exam_id = x.id and d.topic = g.topic
                                 and (g.difficulty is null or d.difficulty = g.difficulty))
                            > (select count(*) from questions q join course_versions v on v.course_id = q.course_id
                               where v.id = x.version_id and q.topic = g.topic and q.retired_at is null
                                 and (g.difficulty is null or q.difficulty = g.difficulty)
                                 and not exists (select 1 from exam_questions f
                                                 where f.exam_id = x.id and f.question_id = q.id)))
         from exams x where x.version_id = $1 order by x.title, x.id",
    )
    .bind(version_id)
    .fetch_all(&mut *db)
    .await?;
    for (id, empty, unused, retired, small) in exams {
        let checks = [
            ("exam_no_questions", empty),
            ("exam_not_used", unused),
            ("exam_retired_question", retired),
            ("exam_pool_small", small),
        ];
        for (code, bad) in checks {
            if bad {
                found.push(problem(code, None, None, Some(id)));
            }
        }
    }
    let assignments: Vec<(Uuid, bool, bool)> = sqlx::query_as(
        "select t.id, jsonb_array_length(t.rubric) = 0,
                not exists (select 1 from criteria c where c.version_id = t.version_id and c.kind = 'assignment'
                            and c.config->>'assignmentId' = t.id::text)
         from assignments t where t.version_id = $1 order by t.title, t.id",
    )
    .bind(version_id)
    .fetch_all(&mut *db)
    .await?;
    for (id, bare, unused) in assignments {
        for (code, bad) in [("assignment_no_rubric", bare), ("assignment_not_used", unused)] {
            if bad {
                let mut entry = problem(code, None, None, None);
                entry["assignmentId"] = json!(id);
                found.push(entry);
            }
        }
    }
    let unlinked: i64 = sqlx::query_scalar(
        "select count(*) from criteria c where c.version_id = $1 and c.kind = 'assignment'
           and not exists (select 1 from assignments t where t.version_id = $1 and t.id::text = c.config->>'assignmentId')",
    )
    .bind(version_id)
    .fetch_one(&mut *db)
    .await?;
    found.extend((0..unlinked).map(|_| problem("criterion_assignment_missing", None, None, None)));
    let (no_criteria, dangling): (bool, i64) = sqlx::query_as(
        "select not exists (select 1 from criteria c where c.version_id = v.id),
                (select count(*) from criteria c where c.version_id = v.id and c.kind = 'exam'
                 and not exists (select 1 from exams x where x.version_id = v.id and x.id::text = c.config->>'examId'))
         from course_versions v where v.id = $1",
    )
    .bind(version_id)
    .fetch_one(db)
    .await?;
    if no_criteria {
        found.push(problem("no_criteria", None, None, None));
    }
    found.extend((0..dangling).map(|_| problem("criterion_exam_missing", None, None, None)));
    Ok(found)
}

pub async fn check(pool: &PgPool, actor: Uuid, version_id: Uuid) -> Result<Value, StoreError> {
    let mut db = pool.acquire().await?;
    authoring::read(&mut db, actor, version_id).await?;
    Ok(json!({ "problems": problems(&mut db, version_id).await? }))
}

async fn require_complete(db: &mut PgConnection, version_id: Uuid) -> Result<(), StoreError> {
    problems(db, version_id).await?.is_empty().then_some(()).ok_or(StoreError::VersionIncomplete)
}

async fn record(
    db: &mut PgConnection,
    actor: Uuid,
    action: &str,
    version_id: Uuid,
    detail: Value,
) -> Result<(), StoreError> {
    audit::record(db, Some(actor), None, action, "course_version", &version_id.to_string(), detail).await
}

/// Đọc lại sau khi đổi trạng thái, giữ quyền đã kiểm trước đó.
async fn reread(db: &mut PgConnection, actor: Uuid, mut held: authoring::Version) -> Result<Value, StoreError> {
    (held.status, held.submitted_by) =
        sqlx::query_as("select status::text, submitted_by from course_versions where id = $1")
            .bind(held.id)
            .fetch_one(&mut *db)
            .await?;
    version::view(db, actor, &held).await
}

pub async fn submit(pool: &PgPool, actor: Uuid, version_id: Uuid, changes: &str) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let held = authoring::editable(&mut tx, actor, version_id).await?;
    // Câu trong đề không đổi giữa lúc kiểm và lúc khóa bản.
    sqlx::query(
        "select s.id from questions s join exam_questions q on q.question_id = s.id
         join exams x on x.id = q.exam_id where x.version_id = $1 order by s.id for share of s",
    )
    .bind(version_id)
    .execute(&mut *tx)
    .await?;
    require_complete(&mut tx, version_id).await?;
    sqlx::query(
        "update course_versions set status = 'in_review', changes = $2, submitted_by = $3, submitted_at = now()
         where id = $1",
    )
    .bind(version_id)
    .bind(changes)
    .bind(actor)
    .execute(&mut *tx)
    .await?;
    record(&mut tx, actor, "version.submitted", version_id, json!({})).await?;
    let view = reread(&mut tx, actor, held).await?;
    tx.commit().await?;
    Ok(view)
}

async fn back_to_draft(db: &mut PgConnection, version_id: Uuid) -> Result<(), StoreError> {
    sqlx::query("update course_versions set status = 'draft', submitted_by = null, submitted_at = null where id = $1")
        .bind(version_id)
        .execute(db)
        .await?;
    Ok(())
}

pub async fn withdraw(pool: &PgPool, actor: Uuid, version_id: Uuid) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let held = authoring::lock(&mut tx, actor, version_id).await?;
    if !held.manages {
        return Err(StoreError::NotFound);
    }
    if held.status != "in_review" {
        return Err(StoreError::Conflict);
    }
    back_to_draft(&mut tx, version_id).await?;
    record(&mut tx, actor, "version.withdrawn", version_id, json!({})).await?;
    let view = reread(&mut tx, actor, held).await?;
    tx.commit().await?;
    Ok(view)
}

/// Xuất bản hoặc trả lại. Người gửi nhận thư; lời trả lại thành một góp ý chưa xử lý.
pub async fn decide(
    pool: &PgPool,
    actor: Uuid,
    version_id: Uuid,
    publish: bool,
    comment: Option<&str>,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let held = authoring::lock(&mut tx, actor, version_id).await?;
    if held.status != "in_review" {
        return Err(StoreError::Conflict);
    }
    let own = held.submitted_by == Some(actor);
    if !held.admin && (own || !held.reviewer) {
        return Err(StoreError::Forbidden);
    }
    if publish {
        require_complete(&mut tx, version_id).await?;
        let open: bool = sqlx::query_scalar(
            "select exists (select 1 from review_comments where version_id = $1 and resolved_at is null)",
        )
        .bind(version_id)
        .fetch_one(&mut *tx)
        .await?;
        if open {
            return Err(StoreError::Conflict);
        }
        sqlx::query(
            "update course_versions set status = 'published', published_at = now(), published_by = $2 where id = $1",
        )
        .bind(version_id)
        .bind(actor)
        .execute(&mut *tx)
        .await?;
    } else {
        back_to_draft(&mut tx, version_id).await?;
        sqlx::query("insert into review_comments (version_id, author_id, body) values ($1, $2, $3)")
            .bind(version_id)
            .bind(actor)
            .bind(comment)
            .execute(&mut *tx)
            .await?;
    }
    let payload = json!({ "version_id": version_id, "user_id": held.submitted_by, "published": publish, "comment": comment });
    jobs::enqueue(&mut tx, jobs::VERSION_REVIEWED, payload).await?;
    let action = if publish { "version.published" } else { "version.returned" };
    let detail = if publish { json!({ "selfApproved": own }) } else { json!({}) };
    record(&mut tx, actor, action, version_id, detail).await?;
    let view = reread(&mut tx, actor, held).await?;
    tx.commit().await?;
    Ok(view)
}

/// Ngừng mở lớp mới bằng bản này. Khóa đang ở danh mục phải còn một bản xuất bản khác.
pub async fn archive(pool: &PgPool, actor: Uuid, version_id: Uuid) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let course_id = authoring::read(&mut tx, actor, version_id).await?.course_id;
    workspace::lock_course(&mut tx, actor, course_id).await?;
    let held = authoring::lock(&mut tx, actor, version_id).await?;
    if held.status != "published" {
        return Err(StoreError::Conflict);
    }
    let last_listed: bool = sqlx::query_scalar(
        "select c.listed_at is not null and not exists (select 1 from course_versions v
             where v.course_id = c.id and v.status = 'published' and v.id <> $2)
         from courses c where c.id = $1",
    )
    .bind(course_id)
    .bind(version_id)
    .fetch_one(&mut *tx)
    .await?;
    if last_listed {
        return Err(StoreError::Conflict);
    }
    sqlx::query("update course_versions set status = 'archived' where id = $1")
        .bind(version_id)
        .execute(&mut *tx)
        .await?;
    record(&mut tx, actor, "version.archived", version_id, json!({})).await?;
    let view = reread(&mut tx, actor, held).await?;
    tx.commit().await?;
    Ok(view)
}

#[derive(sqlx::FromRow)]
pub struct Notice {
    pub email: String,
    pub full_name: String,
    pub course_title: String,
    pub number: i32,
}

/// Người nhận thư kết quả duyệt; `None` khi tài khoản đã khóa hoặc bản đã bị bỏ.
pub async fn notice(pool: &PgPool, user_id: Uuid, version_id: Uuid) -> Result<Option<Notice>, StoreError> {
    Ok(sqlx::query_as(
        "select u.email, u.full_name, c.title as course_title, v.number
         from users u, course_versions v join courses c on c.id = v.course_id
         where u.id = $1 and v.id = $2 and u.disabled_at is null",
    )
    .bind(user_id)
    .bind(version_id)
    .fetch_optional(pool)
    .await?)
}
