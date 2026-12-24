//! Lớp của chính học viên. Mọi câu đều lọc theo người gọi.
use serde_json::Value;
use sqlx::PgPool;
use uuid::Uuid;

use crate::{Paging, StoreError, grading::{can_appeal, topics}};

/// `MyEnrollment` của ghi danh `e`, lớp `cl`.
macro_rules! summary {
    () => {
        concat!(
            "jsonb_build_object('enrollmentId', e.id, 'classTitle', cl.title, 'kind', cl.kind,
               'courseTitle', (select co.title from course_versions v join courses co on co.id = v.course_id
                               where v.id = cl.version_id),
               'startsOn', cl.starts_on, 'endsOn', cl.ends_on, 'expiresAt', ",
            utc!("e.expires_at"),
            ", 'released', exists (select 1 from decisions d where d.enrollment_id = e.id),
               'certificateCode', ",
            certificate_code!(),
            ") || ",
            progress!()
        )
    };
}

/// Đang học trước, rồi ghi danh mới nhất trước. `finished`: đã công bố hoặc đã hết hạn học.
pub async fn list(pool: &PgPool, user_id: Uuid, finished: Option<bool>, page: Paging) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(listing!(
        "select * from (
           select e.id, e.created_at,
                  coalesce(e.expires_at < now(), false)
                  or exists (select 1 from decisions d where d.enrollment_id = e.id) as finished
           from enrollments e where e.user_id = $1 and e.withdrawn_at is null) x
         where ($2::bool is null or x.finished = $2)",
        "finished, created_at desc, id desc",
        concat!(
            "(select ", summary!(), " from enrollments e join classes cl on cl.id = e.class_id where e.id = f.id)"
        ),
        "$3",
        "$4"
    ))
    .bind(user_id)
    .bind(finished)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// `MyEnrollmentDetail`. Điểm do người chấm chỉ hiện sau khi công bố.
pub async fn detail(pool: &PgPool, user_id: Uuid, enrollment_id: Uuid) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!(
        "select ",
        summary!(),
        " || jsonb_build_object(
           'criteria', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'position', c.position,
                          'label', c.label, 'kind', c.kind, 'required', c.required) order by c.position), '[]'::jsonb)
                        from criteria c where c.version_id = cl.version_id),
           'evidence', (select coalesce(jsonb_agg(jsonb_build_object('criterionId', c.id, 'status', ",
        latest_status!(),
        ") order by c.position), '[]'::jsonb) from criteria c where c.version_id = cl.version_id),
           'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'startsAt', ",
        utc!("t.starts_at"),
        ", 'endsAt', ",
        utc!("t.ends_at"),
        ", 'venue', t.venue, 'joinUrl', t.join_url) order by t.starts_at, t.id), '[]'::jsonb)
                        from class_sessions t where t.class_id = cl.id),
           'lessons', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'chapter', l.chapter,
                          'position', l.position, 'title', l.title, 'required', l.required,
                          'scorm', l.scorm_package_id is not null,
                          'status', coalesce(st.lesson_status, case when pr.completed_at is not null then 'completed'
                              when pr.lesson_id is not null then 'incomplete' end, 'not attempted'))
                          order by l.position), '[]'::jsonb)
                       from lessons l left join scorm_states st on st.lesson_id = l.id and st.enrollment_id = e.id
                       left join lesson_progress pr on pr.lesson_id = l.id and pr.enrollment_id = e.id
                       where l.version_id = cl.version_id),
           'exams', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'title', x.title,
                        'durationMinutes', x.duration_minutes, 'passPercent', x.pass_percent,
                        'attemptsLeft', greatest(x.max_attempts - (select count(*) from attempts a
                            where a.exam_id = x.id and a.enrollment_id = e.id), 0),
                        'openAttemptId', (select a.id from attempts a
                            where a.exam_id = x.id and a.enrollment_id = e.id and a.status = 'in_progress'),
                        'last', (select jsonb_build_object('attemptId', a.id, 'status', a.status,
                                   'submittedAt', ",
        utc!("a.submitted_at"),
        ", 'maxScore', a.max_score, 'score', shown.score,
                                   'passed', shown.score::bigint * 100 >= a.max_score::bigint * x.pass_percent,
                                   'topics', case when a.status = 'graded' and shown.score is not null then ",
        topics!(),
        " else '[]'::jsonb end,
                                   'canAppeal', ",
        can_appeal!(),
        ")
                                 from attempts a
                                 cross join lateral (select case when a.graded_by is null or exists
                                     (select 1 from decisions d where d.enrollment_id = e.id)
                                   then a.score end as score) shown
                                 where a.exam_id = x.id and a.enrollment_id = e.id and a.status <> 'in_progress'
                                 order by a.number desc limit 1)) order by x.title, x.id), '[]'::jsonb)
                     from exams x where x.version_id = cl.version_id),
           'requirements', (select coalesce(jsonb_agg(jsonb_build_object('title', rc.title, 'met',
                                exists (select 1 from course_passes cp
                                        where cp.course_id = rq.requires_id and cp.user_id = e.user_id))
                              order by rc.title, rc.id), '[]'::jsonb)
                            from course_versions rv
                            join course_requirements rq on rq.course_id = rv.course_id
                            join courses rc on rc.id = rq.requires_id
                            where rv.id = cl.version_id),
           'extraPercent', (select ac.extra_percent from accommodations ac where ac.enrollment_id = e.id),
           'assignments', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title,
                        'dueAt', ",
        utc!("(e.created_at + make_interval(days => t.due_days))"),
        ",
                        'state', case when n.passed then 'passed' else coalesce(
                            case n.last when 'graded' then 'failed' else n.last end, 'none') end,
                        'submissionsLeft', greatest(t.max_submissions - n.sent, 0)) order by t.title, t.id), '[]'::jsonb)
                     from assignments t
                     cross join lateral (
                       select count(*) filter (where s.state <> 'draft') as sent,
                              coalesce(bool_or(s.passed), false) as passed,
                              (array_agg(s.state::text order by s.number desc))[1] as last
                       from submissions s where s.assignment_id = t.id and s.enrollment_id = e.id) n
                     where t.version_id = cl.version_id),
           'canAskExtension', cl.kind = 'self_paced' and cl.cancelled_at is null
                and coalesce(e.expires_at > now() - interval '30 days', false))
         from enrollments e join classes cl on cl.id = e.class_id
         where e.id = $2 and e.user_id = $1 and e.withdrawn_at is null"
    ))
    .bind(user_id)
    .bind(enrollment_id)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)
}
