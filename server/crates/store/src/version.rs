//! `VersionDetail`, mục lục, điều kiện và hàng chờ duyệt.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, audit, authoring};

/// `VersionDetail`. Người gọi đã kiểm quyền và đưa vào `version` trạng thái hiện tại.
pub(crate) async fn view(db: &mut PgConnection, actor: Uuid, version: &authoring::Version) -> Result<Value, StoreError> {
    let mut detail: Value = sqlx::query_scalar(concat!(
        "select jsonb_build_object('id', v.id, 'number', v.number, 'status', v.status, 'rowVersion', v.row_version,
           'changes', v.changes, 'course', jsonb_build_object('id', c.id, 'code', c.code, 'title', c.title),
           'chapters', (select coalesce(jsonb_agg(jsonb_build_object('title', ch.chapter, 'lessons', ch.lessons)
                               order by ch.first), '[]'::jsonb)
              from (select l.chapter, min(l.position) as first, jsonb_agg(jsonb_build_object('id', l.id,
                       'title', l.title, 'scorm', l.scorm_package_id is not null, 'required', l.required,
                       'minutes', l.minutes, 'blocks', coalesce(jsonb_array_length(l.blocks), 0))
                       order by l.position) as lessons
                    from lessons l where l.version_id = v.id group by l.chapter) ch),
           'exams', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title,
                       'questions', (select count(*) from exam_questions q where q.exam_id = x.id)
                          + (select coalesce(sum(d.count), 0) from exam_draws d where d.exam_id = x.id),
                       'points', (select coalesce(sum(q.points), 0) from exam_questions q where q.exam_id = x.id)
                          + (select coalesce(sum(d.count * d.points), 0) from exam_draws d where d.exam_id = x.id),
                       'durationMinutes', x.duration_minutes, 'passPercent', x.pass_percent,
                       'maxAttempts', x.max_attempts) order by x.title, x.id), '[]'::jsonb)
                     from exams x where x.version_id = v.id),
           'assignments', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title,
                       'points', (select coalesce(sum((r->>'maxPoints')::int), 0) from jsonb_array_elements(t.rubric) r),
                       'passPercent', t.pass_percent, 'peerReviews', t.peer_reviews) order by t.title, t.id), '[]'::jsonb)
                     from assignments t where t.version_id = v.id),
           'criteria', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'position', k.position,
                          'label', k.label, 'kind', k.kind, 'required', k.required,
                          'minPercent', (k.config->>'minPercent')::int, 'examId', k.config->>'examId',
                          'assignmentId', k.config->>'assignmentId')
                          order by k.position), '[]'::jsonb)
                        from criteria k where k.version_id = v.id),
           'openComments', (select count(*) from review_comments r where r.version_id = v.id and r.resolved_at is null),
           'submittedBy', (select u.full_name from users u where u.id = v.submitted_by),
           'submittedAt', ",
        utc!("v.submitted_at"),
        ", 'basedOn', (select b.number from course_versions b where b.id = v.based_on))
         from course_versions v join courses c on c.id = v.course_id where v.id = $1"
    ))
    .bind(version.id)
    .fetch_one(db)
    .await?;
    let (draft, waiting) = (version.is_draft(), version.status == "in_review");
    let reviews = version.admin || (version.reviewer && version.submitted_by != Some(actor));
    detail["submittedByMe"] = (version.submitted_by == Some(actor)).into();
    detail["can"] = json!({
        "edit": version.manages && draft,
        "submit": version.manages && draft,
        "withdraw": version.manages && waiting,
        "review": waiting && reviews,
        "archive": version.manages && version.status == "published",
        "export": version.manages,
    });
    Ok(detail)
}

pub async fn get(pool: &PgPool, actor: Uuid, version_id: Uuid) -> Result<Value, StoreError> {
    let mut db = pool.acquire().await?;
    let version = authoring::read(&mut db, actor, version_id).await?;
    view(&mut db, actor, &version).await
}

/// Khóa bản nháp và đối chiếu `rowVersion` của mục lục và điều kiện.
async fn editable_at(
    db: &mut PgConnection,
    actor: Uuid,
    version_id: Uuid,
    row_version: i32,
) -> Result<authoring::Version, StoreError> {
    let version = authoring::editable(db, actor, version_id).await?;
    if version.row_version != row_version {
        return Err(StoreError::Conflict);
    }
    Ok(version)
}

/// Ghi nhật ký, tăng `rowVersion` và đọc lại.
async fn saved(
    db: &mut PgConnection,
    actor: Uuid,
    mut version: authoring::Version,
    action: &str,
) -> Result<Value, StoreError> {
    authoring::touch(&mut *db, version.id).await?;
    version.row_version += 1;
    audit::record(&mut *db, Some(actor), None, action, "course_version", &version.id.to_string(), json!({})).await?;
    view(db, actor, &version).await
}

/// `chapters`: (tên chương, mã bài theo thứ tự). Phải chứa đúng mọi bài của bản, mỗi bài một lần.
pub async fn save_outline(
    pool: &PgPool,
    actor: Uuid,
    version_id: Uuid,
    row_version: i32,
    chapters: &[(String, Vec<Uuid>)],
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let version = editable_at(&mut tx, actor, version_id, row_version).await?;
    let ids: Vec<Uuid> = chapters.iter().flat_map(|(_, ids)| ids.iter().copied()).collect();
    let titles: Vec<&str> = chapters.iter().flat_map(|(title, ids)| ids.iter().map(move |_| title.as_str())).collect();
    let mut given = ids.clone();
    given.sort_unstable();
    let mut held: Vec<Uuid> = sqlx::query_scalar("select id from lessons where version_id = $1")
        .bind(version_id)
        .fetch_all(&mut *tx)
        .await?;
    held.sort_unstable();
    if given != held {
        return Err(StoreError::Conflict);
    }
    sqlx::query(
        "update lessons l set position = n.position, chapter = n.chapter
         from unnest($2::uuid[], $3::text[]) with ordinality as n(id, chapter, position)
         where l.id = n.id and l.version_id = $1",
    )
    .bind(version_id)
    .bind(&ids)
    .bind(&titles)
    .execute(&mut *tx)
    .await?;
    let view = saved(&mut tx, actor, version, "version.outline_saved").await?;
    tx.commit().await?;
    Ok(view)
}

/// Đã qua kiểm ở `api`: `min_percent` chỉ có ở `attendance`; `exam_id`, `assignment_id` chỉ và luôn có ở loại đó.
pub struct Criterion {
    pub id: Option<Uuid>,
    pub label: String,
    pub kind: String,
    pub required: bool,
    pub min_percent: Option<i32>,
    pub exam_id: Option<Uuid>,
    pub assignment_id: Option<Uuid>,
}

/// Thay cả danh sách theo thứ tự gửi. Điều kiện giữ `id` thì giữ `lineage_id`.
pub async fn save_criteria(
    pool: &PgPool,
    actor: Uuid,
    version_id: Uuid,
    row_version: i32,
    items: &[Criterion],
) -> Result<Value, StoreError> {
    let mut tx = pool.begin().await?;
    let version = editable_at(&mut tx, actor, version_id, row_version).await?;
    let old: Vec<(Uuid, Uuid)> = sqlx::query_as("delete from criteria where version_id = $1 returning id, lineage_id")
        .bind(version_id)
        .fetch_all(&mut *tx)
        .await?;
    let exams: Vec<Uuid> = sqlx::query_scalar("select id from exams where version_id = $1")
        .bind(version_id)
        .fetch_all(&mut *tx)
        .await?;
    let assignments: Vec<Uuid> = sqlx::query_scalar("select id from assignments where version_id = $1")
        .bind(version_id)
        .fetch_all(&mut *tx)
        .await?;
    for (position, item) in (1_i32..).zip(items) {
        let invalid = |field: &str, message| StoreError::Field(format!("items.{}.{field}", position - 1), message);
        let lineage = match item.id {
            Some(id) => Some(old.iter().find(|o| o.0 == id).ok_or_else(|| invalid("id", "Điều kiện không thuộc bản này."))?.1),
            None => None,
        };
        if item.exam_id.is_some_and(|x| !exams.contains(&x)) {
            return Err(invalid("examId", "Bài thi không thuộc bản này."));
        }
        if item.assignment_id.is_some_and(|x| !assignments.contains(&x)) {
            return Err(invalid("assignmentId", "Bài nộp không thuộc bản này."));
        }
        sqlx::query(
            "insert into criteria (id, lineage_id, version_id, position, label, kind, required, config)
             values (coalesce($1, gen_random_uuid()), coalesce($2, gen_random_uuid()), $3, $4, $5,
                     $6::criterion_kind, $7,
                     jsonb_strip_nulls(jsonb_build_object('minPercent', $8::int, 'examId', $9::uuid, 'assignmentId', $10::uuid)))",
        )
        .bind(item.id)
        .bind(lineage)
        .bind(version_id)
        .bind(position)
        .bind(&item.label)
        .bind(&item.kind)
        .bind(item.required)
        .bind(item.min_percent)
        .bind(item.exam_id)
        .bind(item.assignment_id)
        .execute(&mut *tx)
        .await?;
    }
    let view = saved(&mut tx, actor, version, "version.criteria_saved").await?;
    tx.commit().await?;
    Ok(view)
}

/// Bản chờ duyệt người gọi duyệt được, chờ lâu nhất trước. Không phải quản trị hay chủ khóa thì `NotFound`.
pub async fn reviews(pool: &PgPool, actor: Uuid, term: &str, page: Paging) -> Result<Value, StoreError> {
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
            "select v.id, v.submitted_at from course_versions v join courses c on c.id = v.course_id
             where v.status = 'in_review' and (",
            is_admin!(),
            " or ",
            reviews_course!(),
            ") and ",
            contains_text!("c.code || ' ' || c.title", "$2")
        ),
        "submitted_at, id",
        concat!(
            "(select jsonb_build_object('versionId', v.id, 'number', v.number, 'courseCode', c.code,
                'courseTitle', c.title, 'changes', v.changes,
                'submittedBy', (select u.full_name from users u where u.id = v.submitted_by),
                'submittedAt', ",
            utc!("v.submitted_at"),
            ", 'openComments', (select count(*) from review_comments r
                                 where r.version_id = v.id and r.resolved_at is null))
               from course_versions v join courses c on c.id = v.course_id where v.id = f.id)"
        ),
        "$3",
        "$4"
    ))
    .bind(actor)
    .bind(term)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}
