//! Xem trước và công bố. Quyết định, chứng chỉ, nhật ký và việc gửi thư cùng một transaction.
use serde_json::{Value, json};
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{
    StoreError, audit, jobs,
    staff::{self, Role},
};

/// Người chưa công bố và lý do giữ lại của từng người. `own` là ghi danh của chính người công bố.
#[derive(sqlx::FromRow)]
pub struct Candidate {
    pub enrollment_id: Uuid,
    pub full_name: String,
    pub reasons: Value,
    own: bool,
}

/// `viewer` là người sẽ công bố: kết quả thực hành do chính họ ghi, và ghi danh của chính họ, bị giữ lại.
async fn candidates(db: &mut PgConnection, viewer: Uuid, class_id: Uuid) -> Result<Vec<Candidate>, StoreError> {
    Ok(sqlx::query_as(
        "select e.id as enrollment_id, u.full_name, e.user_id = $1 as own,
                coalesce(jsonb_agg(jsonb_build_object('kind', r.kind, 'criterionId', c.id) order by c.position)
                         filter (where r.kind is not null), '[]'::jsonb) as reasons
         from enrollments e
         join users u on u.id = e.user_id
         join classes cl on cl.id = e.class_id
         left join criteria c on c.version_id = cl.version_id
         left join lateral (select v.status, v.recorded_by from evidence v
                            where v.enrollment_id = e.id and v.criterion_id = c.id order by v.id desc limit 1) now on true
         left join lateral (
           select case
             when c.id is not null and e.user_id = $1 then 'recorded_by_you'
             when c.kind = 'practical' and now.status <> 'missing' and now.recorded_by = $1 then 'recorded_by_you'
             when c.required and now.status = 'failed' then 'failed'
             when c.required and (now.status is null or now.status = 'missing') then 'missing'
           end as kind) r on true
         where e.class_id = $2 and e.withdrawn_at is null and not exists (select 1 from decisions d where d.enrollment_id = e.id)
         group by e.id, u.full_name
         order by u.full_name, e.id",
    )
    .bind(viewer)
    .bind(class_id)
    .fetch_all(db)
    .await?)
}

fn is_ready(candidate: &Candidate) -> bool {
    !candidate.own && candidate.reasons.as_array().is_some_and(Vec::is_empty)
}

/// Điều phối viên của lớp hoặc quản trị. Trả (đủ điều kiện, bị giữ lại).
pub async fn preview(pool: &PgPool, actor: Uuid, class_id: Uuid) -> Result<(Vec<Candidate>, Vec<Candidate>), StoreError> {
    let mut db = pool.acquire().await?;
    staff::require(&mut db, actor, class_id, Role::Coordinator).await?;
    Ok(candidates(&mut db, actor, class_id).await?.into_iter().partition(is_ready))
}

pub struct Released {
    pub released: usize,
    pub held: usize,
}

/// `expected` phải đúng bằng tập người đủ điều kiện lúc này, không thì `Conflict` và không ai được công bố.
pub async fn release(pool: &PgPool, actor: Uuid, class_id: Uuid, expected: &[Uuid]) -> Result<Released, StoreError> {
    let mut tx = pool.begin().await?;
    staff::require(&mut tx, actor, class_id, Role::Coordinator).await?;
    // Khóa lớp rồi mọi ghi danh: chặn công bố song song, ghi danh và ghi bằng chứng tới khi xong.
    sqlx::query("select id from classes where id = $1 for no key update").bind(class_id).execute(&mut *tx).await?;
    staff::require_running(&mut tx, class_id).await?;
    sqlx::query("select id from enrollments where class_id = $1 order by id for no key update")
        .bind(class_id)
        .execute(&mut *tx)
        .await?;
    let (ready, held): (Vec<Candidate>, Vec<Candidate>) =
        candidates(&mut tx, actor, class_id).await?.into_iter().partition(is_ready);
    let mut ids: Vec<Uuid> = ready.iter().map(|c| c.enrollment_id).collect();
    ids.sort_unstable();
    let mut expected = expected.to_vec();
    expected.sort_unstable();
    if ids != expected {
        return Err(StoreError::Conflict);
    }
    sqlx::query("insert into decisions (enrollment_id, passed, released_by) select x, true, $2 from unnest($1::uuid[]) x")
        .bind(&ids)
        .bind(actor)
        .execute(&mut *tx)
        .await?;
    issue(&mut tx, &ids, actor).await?;
    let detail = json!({ "released": ids.len(), "held": held.len(), "enrollmentIds": ids });
    audit::record(&mut tx, Some(actor), None, "results.released", "class", &class_id.to_string(), detail).await?;
    let mails = ids.iter().map(|id| json!({ "enrollment_id": id })).collect();
    jobs::enqueue_each(&mut tx, jobs::CERTIFICATE_ISSUED, mails).await?;
    tx.commit().await?;
    Ok(Released { released: ids.len(), held: held.len() })
}

/// Cấp chứng chỉ cho các ghi danh đã có quyết định đạt.
pub(crate) async fn issue(db: &mut PgConnection, ids: &[Uuid], actor: Uuid) -> Result<(), StoreError> {
    // 122 bit ngẫu nhiên, không đoán được.
    sqlx::query(
        "insert into certificates (public_code, enrollment_id, issued_by, expires_on)
         select replace(gen_random_uuid()::text, '-', ''), e.id, $2,
                ((now() at time zone 'Asia/Ho_Chi_Minh')::date + make_interval(months => co.validity_months))::date
         from unnest($1::uuid[]) x
         join enrollments e on e.id = x
         join classes cl on cl.id = e.class_id
         join course_versions v on v.id = cl.version_id
         join courses co on co.id = v.course_id",
    )
    .bind(ids)
    .bind(actor)
    .execute(db)
    .await?;
    Ok(())
}
