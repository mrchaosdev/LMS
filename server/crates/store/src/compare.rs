//! Khác biệt giữa một bản và bản xuất bản nó chép từ.
use lms_domain::diff::{self, Item};
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool, types::Json};
use uuid::Uuid;

use crate::{StoreError, authoring};

type Items = Json<Vec<Item>>;

/// Bài, bài thi và điều kiện của một bản, mỗi loại theo thứ tự cố định.
async fn content(db: &mut PgConnection, version_id: Option<Uuid>) -> Result<[Vec<Item>; 4], StoreError> {
    let Some(version_id) = version_id else { return Ok(Default::default()) };
    let (Json(lessons), Json(exams), Json(criteria), Json(assignments)): (Items, Items, Items, Items) =
        sqlx::query_as(
            "select
              (select coalesce(jsonb_agg(jsonb_build_object('lineage', l.lineage_id, 'id', l.id, 'title', l.title,
                  'parts', jsonb_build_object('chapter', l.chapter, 'required', l.required, 'minutes', l.minutes,
                     'content', coalesce(l.blocks, to_jsonb(l.scorm_package_id)))) order by l.position), '[]')
               from lessons l where l.version_id = $1),
              (select coalesce(jsonb_agg(jsonb_build_object('lineage', x.lineage_id, 'id', x.id, 'title', x.title,
                  'parts', jsonb_build_object('duration', x.duration_minutes, 'passPercent', x.pass_percent,
                     'maxAttempts', x.max_attempts,
                     'questions', (select jsonb_agg(jsonb_build_array(q.question_id, q.points) order by q.position)
                                   from exam_questions q where q.exam_id = x.id),
                     'draws', (select jsonb_agg(jsonb_build_array(d.topic, d.difficulty, d.count, d.points)
                                   order by d.position) from exam_draws d where d.exam_id = x.id))) order by x.lineage_id), '[]')
               from exams x where x.version_id = $1),
              (select coalesce(jsonb_agg(jsonb_build_object('lineage', c.lineage_id, 'id', c.id, 'title', c.label,
                  'parts', jsonb_build_object('kind', c.kind, 'required', c.required, 'config',
                     c.config || jsonb_strip_nulls(jsonb_build_object('examId',
                        (select x.lineage_id from exams x
                         where x.version_id = c.version_id and x.id::text = c.config->>'examId'),
                        'assignmentId', (select t.lineage_id from assignments t
                         where t.version_id = c.version_id and t.id::text = c.config->>'assignmentId')))))
                  order by c.position), '[]')
               from criteria c where c.version_id = $1),
              (select coalesce(jsonb_agg(jsonb_build_object('lineage', t.lineage_id, 'id', t.id, 'title', t.title,
                  'parts', jsonb_build_object('instructions', t.instructions, 'template', t.template_id,
                     'rubric', t.rubric, 'passPercent', t.pass_percent, 'maxSubmissions', t.max_submissions,
                     'dueDays', t.due_days, 'peerReviews', t.peer_reviews)) order by t.lineage_id), '[]')
               from assignments t where t.version_id = $1)",
        )
        .bind(version_id)
        .fetch_one(db)
        .await?;
    Ok([lessons, exams, criteria, assignments])
}

/// `VersionChanges`. Bản đầu tiên thì mọi thứ là `added`.
pub async fn changes(pool: &PgPool, actor: Uuid, version_id: Uuid) -> Result<Value, StoreError> {
    let mut db = pool.acquire().await?;
    authoring::read(&mut db, actor, version_id).await?;
    let (based_on, number): (Option<Uuid>, Option<i32>) = sqlx::query_as(
        "select v.based_on, b.number from course_versions v
         left join course_versions b on b.id = v.based_on where v.id = $1",
    )
    .bind(version_id)
    .fetch_one(&mut *db)
    .await?;
    let [old_lessons, old_exams, old_criteria, old_assignments] = content(&mut db, based_on).await?;
    let [lessons, exams, criteria, assignments] = content(&mut db, Some(version_id)).await?;
    let mut criteria = diff::changes(&old_criteria, &criteria);
    // Tên điều kiện trong hợp đồng là `label`.
    for field in criteria.iter_mut().flat_map(|c| c.fields.iter_mut()).filter(|f| *f == "title") {
        *field = "label".to_owned();
    }
    Ok(json!({
        "basedOn": number,
        "lessons": diff::changes(&old_lessons, &lessons),
        "exams": diff::changes(&old_exams, &exams),
        "criteria": criteria,
        "assignments": diff::changes(&old_assignments, &assignments),
    }))
}
