//! Khóa và các phiên bản của nó: tạo khóa, đổi chủ, mở và bỏ bản nháp.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{StoreError, account, audit, authoring, version};

/// `CourseWorkspace` của khóa người gọi quản lý.
pub(crate) async fn view(db: &mut PgConnection, actor: Uuid, course_id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!(
        "select jsonb_build_object('id', c.id, 'code', c.code, 'title', c.title, 'slug', c.slug,
           'listed', c.listed_at is not null,
           'owner', (select jsonb_build_object('fullName', u.full_name, 'email', u.email)
                     from users u where u.id = c.owner_id),
           'openVersionId', (select v.id from course_versions v
                             where v.course_id = c.id and v.status in ('draft', 'in_review')),
           'requirements', (select coalesce(jsonb_agg(jsonb_build_object('id', rc.id, 'code', rc.code, 'title', rc.title)
                               order by rc.title, rc.id), '[]'::jsonb)
                            from course_requirements rq join courses rc on rc.id = rq.requires_id
                            where rq.course_id = c.id),
           'versions', (select coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'number', v.number,
                  'status', v.status, 'changes', v.changes,
                  'lessons', (select count(*) from lessons l where l.version_id = v.id),
                  'runningClasses', (select count(*) from classes cl where cl.version_id = v.id
                        and cl.cancelled_at is null and ",
        today!(),
        " between cl.starts_on and cl.ends_on),
                  'createdAt', ",
        utc!("v.created_at"),
        ", 'publishedAt', ",
        utc!("v.published_at"),
        ", 'publishedBy', (select u.full_name from users u where u.id = v.published_by))
                order by v.number desc), '[]'::jsonb) from course_versions v where v.course_id = c.id))
         from courses c where c.id = $2 and ",
        manages!()
    ))
    .bind(actor)
    .bind(course_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

pub async fn get(pool: &PgPool, actor: Uuid, course_id: Uuid) -> Result<Value, StoreError> {
    view(&mut *pool.acquire().await?, actor, course_id).await
}

/// Tài khoản đang hoạt động có vai trò `course_owner` nội bộ.
async fn owner_id(db: &mut PgConnection, email: &str, field: &'static str) -> Result<Uuid, StoreError> {
    sqlx::query_scalar(
        "select u.id from users u where lower(u.email) = lower($1) and u.disabled_at is null
           and exists (select 1 from memberships m
                       where m.user_id = u.id and m.role = 'course_owner' and m.organization_id is null)",
    )
    .bind(email)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::Invalid { field, message: "Người này chưa có vai trò chủ khóa học." })
}

/// Tạo khóa kèm bản nháp số 1. Chỉ quản trị chỉ định được chủ khóa khác.
pub async fn create(
    pool: &PgPool,
    actor: Uuid,
    code: &str,
    title: &str,
    owner_email: Option<&str>,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let admin = account::admin(&mut tx, actor).await?;
    let author: bool = sqlx::query_scalar(
        "select exists (select 1 from memberships
                        where user_id = $1 and role = 'course_owner' and organization_id is null)",
    )
    .bind(actor)
    .fetch_one(&mut *tx)
    .await?;
    if !admin && !author {
        return Err(StoreError::NotFound);
    }
    let owner = match owner_email {
        Some(_) if !admin => return Err(StoreError::Forbidden),
        Some(email) => owner_id(&mut tx, email, "ownerEmail").await?,
        None => actor,
    };
    let course_id: Uuid = sqlx::query_scalar(
        "insert into courses (code, title, owner_id) values ($1, $2, $3) on conflict (code) do nothing returning id",
    )
    .bind(code)
    .bind(title)
    .bind(owner)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::Invalid { field: "code", message: "Mã khóa này đã dùng." })?;
    sqlx::query("insert into course_versions (course_id, number, created_by) values ($1, 1, $2)")
        .bind(course_id)
        .bind(actor)
        .execute(&mut *tx)
        .await?;
    let detail = json!({ "ownerId": owner });
    audit::record(&mut tx, Some(actor), None, "course.created", "course", &course_id.to_string(), detail).await?;
    let saved = view(&mut tx, actor, course_id).await?;
    tx.commit().await?;
    Ok(saved)
}

/// Khóa dòng khóa học người gọi quản lý, để hai lệnh tạo hoặc bỏ phiên bản không chen nhau.
pub(crate) async fn lock_course(db: &mut PgConnection, actor: Uuid, course_id: Uuid) -> Result<(), StoreError> {
    sqlx::query_scalar::<_, Uuid>(concat!("select c.id from courses c where c.id = $2 and ", manages!(), " for update"))
        .bind(actor)
        .bind(course_id)
        .fetch_optional(db)
        .await?
        .ok_or(StoreError::NotFound)?;
    Ok(())
}

pub async fn set_owner(
    pool: &PgPool,
    actor: Uuid,
    course_id: Uuid,
    email: &str,
    reason: &str,
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    lock_course(&mut tx, actor, course_id).await?;
    if !account::admin(&mut tx, actor).await? {
        return Err(StoreError::Forbidden);
    }
    let owner = owner_id(&mut tx, email, "email").await?;
    let previous: Option<Uuid> = sqlx::query_scalar("select owner_id from courses where id = $1")
        .bind(course_id)
        .fetch_one(&mut *tx)
        .await?;
    sqlx::query("update courses set owner_id = $2 where id = $1")
        .bind(course_id)
        .bind(owner)
        .execute(&mut *tx)
        .await?;
    let detail = json!({ "from": previous, "to": owner, "reason": reason });
    audit::record(&mut tx, Some(actor), None, "course.owner_changed", "course", &course_id.to_string(), detail).await?;
    let saved = view(&mut tx, actor, course_id).await?;
    tx.commit().await?;
    Ok(saved)
}

/// Chép bài, tệp của bài, bài thi, câu trong đề và điều kiện; `lineage_id` giữ nguyên.
async fn copy_content(db: &mut PgConnection, from: Uuid, to: Uuid) -> Result<(), StoreError> {
    const COPIES: [&str; 7] = [
        "insert into lessons (version_id, chapter, position, title, required, blocks, scorm_package_id, minutes, lineage_id)
         select $2, chapter, position, title, required, blocks, scorm_package_id, minutes, lineage_id
         from lessons where version_id = $1",
        "insert into lesson_assets (lesson_id, asset_id)
         select n.id, a.asset_id from lessons o
         join lesson_assets a on a.lesson_id = o.id
         join lessons n on n.version_id = $2 and n.lineage_id = o.lineage_id
         where o.version_id = $1",
        "insert into exams (version_id, title, duration_minutes, pass_percent, max_attempts, lineage_id)
         select $2, title, duration_minutes, pass_percent, max_attempts, lineage_id from exams where version_id = $1",
        "insert into exam_questions (exam_id, question_id, position, points)
         select n.id, q.question_id, q.position, q.points from exams o
         join exam_questions q on q.exam_id = o.id
         join exams n on n.version_id = $2 and n.lineage_id = o.lineage_id
         where o.version_id = $1",
        "insert into exam_draws (exam_id, position, topic, difficulty, count, points)
         select n.id, d.position, d.topic, d.difficulty, d.count, d.points from exams o
         join exam_draws d on d.exam_id = o.id
         join exams n on n.version_id = $2 and n.lineage_id = o.lineage_id
         where o.version_id = $1",
        "insert into assignments (version_id, lineage_id, title, instructions, template_id, rubric, pass_percent,
             max_submissions, due_days, peer_reviews)
         select $2, lineage_id, title, instructions, template_id, rubric, pass_percent, max_submissions, due_days,
             peer_reviews
         from assignments where version_id = $1",
        "insert into criteria (version_id, position, label, kind, required, config, lineage_id)
         select $2, c.position, c.label, c.kind, c.required,
                c.config
                  || case when n.id is null then '{}'::jsonb else jsonb_build_object('examId', n.id) end
                  || case when t.id is null then '{}'::jsonb else jsonb_build_object('assignmentId', t.id) end,
                c.lineage_id
         from criteria c
         left join exams o on o.version_id = $1 and o.id::text = c.config->>'examId'
         left join exams n on n.version_id = $2 and n.lineage_id = o.lineage_id
         left join assignments p on p.version_id = $1 and p.id::text = c.config->>'assignmentId'
         left join assignments t on t.version_id = $2 and t.lineage_id = p.lineage_id
         where c.version_id = $1",
    ];
    for sql in COPIES {
        sqlx::query(sql).bind(from).bind(to).execute(&mut *db).await?;
    }
    Ok(())
}

/// Bản nháp mới chép từ bản xuất bản mới nhất; bản đã ngừng chỉ dùng khi không còn bản nào đang xuất bản.
pub async fn create_draft(pool: &PgPool, actor: Uuid, course_id: Uuid) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    lock_course(&mut tx, actor, course_id).await?;
    let open: bool = sqlx::query_scalar(
        "select exists (select 1 from course_versions where course_id = $1 and status in ('draft', 'in_review'))",
    )
    .bind(course_id)
    .fetch_one(&mut *tx)
    .await?;
    if open {
        return Err(StoreError::Conflict);
    }
    let source: Uuid = sqlx::query_scalar(
        "select id from course_versions where course_id = $1 and status in ('published', 'archived')
         order by status = 'published' desc, number desc limit 1",
    )
    .bind(course_id)
    .fetch_optional(&mut *tx)
    .await?
    .ok_or(StoreError::Conflict)?;
    let id: Uuid = sqlx::query_scalar(
        "insert into course_versions (course_id, number, based_on, created_by)
         select $1, max(number) + 1, $2, $3 from course_versions where course_id = $1 returning id",
    )
    .bind(course_id)
    .bind(source)
    .bind(actor)
    .fetch_one(&mut *tx)
    .await?;
    copy_content(&mut tx, source, id).await?;
    let detail = json!({ "courseId": course_id, "basedOn": source });
    audit::record(&mut tx, Some(actor), None, "version.created", "course_version", &id.to_string(), detail).await?;
    let draft = authoring::read(&mut tx, actor, id).await?;
    let view = version::view(&mut tx, actor, &draft).await?;
    tx.commit().await?;
    Ok(view)
}

/// Bỏ bản nháp. Khóa chưa có phiên bản nào khác thì bỏ luôn khóa.
/// Trả tiền tố kho của các tệp đã xóa khỏi database, để `api` dọn đĩa.
pub async fn delete_draft(pool: &PgPool, actor: Uuid, version_id: Uuid) -> Result<Vec<String>, StoreError> {
    let mut tx = pool.begin().await?;
    let course_id = authoring::read(&mut tx, actor, version_id).await?.course_id;
    lock_course(&mut tx, actor, course_id).await?;
    authoring::editable(&mut tx, actor, version_id).await.map_err(|e| match e {
        // Người khác vừa bỏ bản này.
        StoreError::NotFound => StoreError::Conflict,
        other => other,
    })?;
    const CONTENT: [&str; 5] = [
        "delete from criteria where version_id = $1",
        "delete from exams where version_id = $1",
        "delete from assignments where version_id = $1",
        "delete from lessons where version_id = $1",
        "delete from course_versions where id = $1",
    ];
    for sql in CONTENT {
        sqlx::query(sql).bind(version_id).execute(&mut *tx).await?;
    }
    let detail = json!({ "courseId": course_id });
    audit::record(&mut tx, Some(actor), None, "version.deleted", "course_version", &version_id.to_string(), detail).await?;
    let left: bool = sqlx::query_scalar("select exists (select 1 from course_versions where course_id = $1)")
        .bind(course_id)
        .fetch_one(&mut *tx)
        .await?;
    let mut orphaned = Vec::new();
    if !left {
        orphaned = sqlx::query_scalar("delete from assets where course_id = $1 returning storage_prefix")
            .bind(course_id)
            .fetch_all(&mut *tx)
            .await?;
        const COURSE: [&str; 2] = [
            "delete from questions where course_id = $1",
            "delete from courses where id = $1",
        ];
        for sql in COURSE {
            sqlx::query(sql).bind(course_id).execute(&mut *tx).await?;
        }
        audit::record(&mut tx, Some(actor), None, "course.deleted", "course", &course_id.to_string(), json!({})).await?;
    }
    tx.commit().await?;
    Ok(orphaned)
}
