//! Người học theo lộ trình: giao, bỏ, tiến độ, và lộ trình của chính mình.
use serde_json::{Value, json};
use sqlx::PgPool;
use time::Date;
use uuid::Uuid;

use crate::{Paging, StoreError, audit, path};

/// Số khóa bắt buộc đã đạt (`done`) và tổng (`total`) của người `pl.user_id` trên lộ trình `pl.path_id`.
macro_rules! path_counts {
    () => {
        "lateral (select count(*) filter (where exists (select 1 from course_passes cp
                      where cp.user_id = pl.user_id and cp.course_id = pc.course_id)) as done, count(*) as total
                  from path_courses pc where pc.path_id = pl.path_id and pc.required) n"
    };
}

/// `behind` là quá hạn mà chưa xong.
macro_rules! path_state {
    () => {
        concat!("case when n.done = n.total then 'done' when pl.due_on < ", today!(), " then 'behind' else 'active' end")
    };
}

/// Người học và tiến độ, chỉ điều phối viên và quản trị vì có email.
pub async fn learners(
    pool: &PgPool,
    actor: Uuid,
    path_id: Uuid,
    term: &str,
    state: Option<&str>,
    page: Paging,
) -> Result<Value, StoreError> {
    let mut db = pool.acquire().await?;
    path::require_editor(&mut db, actor).await?;
    let found: bool = sqlx::query_scalar("select exists (select 1 from learning_paths where id = $1)")
        .bind(path_id)
        .fetch_one(&mut *db)
        .await?;
    if !found {
        return Err(StoreError::NotFound);
    }
    drop(db);
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select * from (select pl.user_id, u.full_name, u.email, pl.due_on, pl.assigned_at, n.done, n.total, ",
            path_state!(),
            " as state from path_learners pl join users u on u.id = pl.user_id, ",
            path_counts!(),
            " where pl.path_id = $1 and pl.removed_at is null and ",
            contains_text!("u.full_name || ' ' || u.email", "$2"),
            ") x where $3::text is null or x.state = $3"
        ),
        "full_name, user_id",
        concat!(
            "jsonb_build_object('userId', f.user_id, 'fullName', f.full_name, 'email', f.email, 'dueOn', f.due_on,
               'done', f.done, 'total', f.total, 'state', f.state, 'assignedAt', ",
            utc!("f.assigned_at"),
            ")"
        ),
        "$4",
        "$5"
    ))
    .bind(path_id)
    .bind(term)
    .bind(state)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

pub struct Assigned {
    pub assigned: u64,
    pub unknown: Vec<String>,
}

/// `emails` đã kiểm dạng và không trùng. Người đã có thì cập nhật hạn. Không tạo tài khoản.
pub async fn assign(
    pool: &PgPool,
    actor: Uuid,
    path_id: Uuid,
    emails: &[String],
    due_on: Option<Date>,
) -> Result<Assigned, StoreError> {
    let mut tx = pool.begin().await?;
    path::require_editor(&mut tx, actor).await?;
    let retired: bool =
        sqlx::query_scalar("select retired_at is not null from learning_paths where id = $1 for share")
            .bind(path_id)
            .fetch_optional(&mut *tx)
            .await?
            .ok_or(StoreError::NotFound)?;
    if retired {
        return Err(StoreError::Conflict);
    }
    let unknown: Vec<String> = sqlx::query_scalar(
        "select x.email from unnest($1::text[]) with ordinality as x(email, n)
         where not exists (select 1 from users u where lower(u.email) = lower(x.email)) order by x.n",
    )
    .bind(emails)
    .fetch_all(&mut *tx)
    .await?;
    let assigned = sqlx::query(
        "insert into path_learners (path_id, user_id, due_on, assigned_by)
         select $1, u.id, $3, $4 from users u
         where lower(u.email) in (select lower(x) from unnest($2::text[]) x) order by u.id
         on conflict (path_id, user_id) do update set due_on = excluded.due_on,
           assigned_by = case when path_learners.removed_at is null then path_learners.assigned_by else excluded.assigned_by end,
           assigned_at = case when path_learners.removed_at is null then path_learners.assigned_at else now() end,
           removed_at = null",
    )
    .bind(path_id)
    .bind(emails)
    .bind(due_on)
    .bind(actor)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    let detail = json!({ "assigned": assigned });
    audit::record(&mut tx, Some(actor), None, "path.assigned", "learning_path", &path_id.to_string(), detail).await?;
    tx.commit().await?;
    Ok(Assigned { assigned, unknown })
}

/// Kết quả học giữ nguyên.
pub async fn unassign(pool: &PgPool, actor: Uuid, path_id: Uuid, user_id: Uuid) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    path::require_editor(&mut tx, actor).await?;
    let removed = sqlx::query(
        "update path_learners set removed_at = now() where path_id = $1 and user_id = $2 and removed_at is null",
    )
    .bind(path_id)
    .bind(user_id)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if removed == 0 {
        return Err(StoreError::NotFound);
    }
    let detail = json!({ "userId": user_id });
    audit::record(&mut tx, Some(actor), None, "path.unassigned", "learning_path", &path_id.to_string(), detail).await?;
    tx.commit().await?;
    Ok(())
}

/// Tối đa 50, gần hạn trước. Khóa đã đạt trước khi được giao vẫn tính là xong.
pub async fn mine(pool: &PgPool, user_id: Uuid) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(concat!(
        "select coalesce(jsonb_agg(t.item order by t.due_on nulls last, t.title, t.id), '[]'::jsonb) from (
           select p.id, p.title, pl.due_on, jsonb_build_object('id', p.id, 'title', p.title, 'summary', p.summary,
             'dueOn', pl.due_on, 'state', ",
        path_state!(),
        ", 'courses', (select coalesce(jsonb_agg(jsonb_build_object('courseId', c.id, 'title', c.title,
                  'slug', case when c.listed_at is not null then c.slug end, 'required', pc.required,
                  'state', case when pass.enrollment_id is not null then 'passed'
                                when study.id is not null then 'studying'
                                when cardinality(m.missing) > 0 then 'locked' else 'ready' end,
                  'enrollmentId', coalesce(pass.enrollment_id, study.id),
                  'missing', case when pass.enrollment_id is null and study.id is null then m.missing
                                  else '{}'::text[] end) order by pc.position), '[]'::jsonb)
               from path_courses pc join courses c on c.id = pc.course_id
               cross join lateral (select ",
        missing_requirements!("c.id", "$1"),
        " as missing) m
               left join lateral (select cp.enrollment_id from course_passes cp
                    join enrollments pe on pe.id = cp.enrollment_id and pe.withdrawn_at is null
                    where cp.user_id = $1 and cp.course_id = c.id order by cp.passed_at desc limit 1) pass on true
               left join lateral (select e.id from enrollments e
                    join classes cl on cl.id = e.class_id
                    join course_versions v on v.id = cl.version_id
                    where e.user_id = $1 and v.course_id = c.id and e.withdrawn_at is null
                      and cl.cancelled_at is null and (e.expires_at is null or e.expires_at > now())
                      and not exists (select 1 from decisions d where d.enrollment_id = e.id)
                    order by e.created_at desc limit 1) study on true
               where pc.path_id = p.id)) as item
           from path_learners pl join learning_paths p on p.id = pl.path_id, ",
        path_counts!(),
        " where pl.user_id = $1 and pl.removed_at is null
           order by pl.due_on nulls last, p.title, p.id limit 50) t"
    ))
    .bind(user_id)
    .fetch_one(pool)
    .await?)
}
