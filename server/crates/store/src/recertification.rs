//! Nhắc tái chứng nhận ở mốc 90, 30, 7 ngày trước khi chứng chỉ hết hạn.
use sqlx::PgPool;
use uuid::Uuid;

use crate::{StoreError, jobs};

/// Xếp thư cho mọi chứng chỉ vừa tới mốc. Mỗi mốc một thư; lỡ nhiều mốc thì chỉ gửi mốc gần nhất
/// và coi các mốc trước là đã xong. Một câu lệnh, nên chạy song song không gửi trùng. Trả số thư đã xếp.
pub async fn enqueue_due(pool: &PgPool) -> Result<u64, StoreError> {
    let queued = sqlx::query(concat!(
        "with due as (
           select x.certificate_id, min(m.days) as milestone
           from (",
        expiring!(),
        ") x
           join users u on u.id = x.user_id and u.disabled_at is null
           join (values (90), (30), (7)) m(days) on x.expires_on - ",
        today!(),
        " between 0 and m.days
           where not x.renewing
           group by x.certificate_id),
         fresh as (
           select d.* from due d where not exists (select 1 from recertification_notices n
             where n.certificate_id = d.certificate_id and n.days_before = d.milestone)),
         marked as (
           insert into recertification_notices (certificate_id, days_before)
           select f.certificate_id, m.days from fresh f join (values (90), (30), (7)) m(days) on m.days >= f.milestone
           on conflict do nothing returning certificate_id, days_before),
         sending as (
           select f.certificate_id, f.milestone from fresh f
           join marked k on k.certificate_id = f.certificate_id and k.days_before = f.milestone),
         logged as (
           insert into audit_log (action, entity, entity_id, detail)
           select 'recertification.reminded', 'certificate', s.certificate_id::text,
                  jsonb_build_object('daysBefore', s.milestone) from sending s)
         insert into jobs (kind, payload)
         select $1, jsonb_build_object('certificate_id', s.certificate_id) from sending s"
    ))
    .bind(jobs::RECERTIFICATION_DUE)
    .execute(pool)
    .await?
    .rows_affected();
    Ok(queued)
}

#[derive(sqlx::FromRow)]
pub struct Notice {
    pub email: String,
    pub full_name: String,
    pub course_title: String,
    pub public_code: String,
    pub expires_on: String,
}

/// `None` khi đã ghi danh lại, đã có chứng chỉ mới, chứng chỉ không còn hiệu lực hoặc đã hết hạn.
pub async fn notice(pool: &PgPool, certificate_id: Uuid) -> Result<Option<Notice>, StoreError> {
    Ok(sqlx::query_as(concat!(
        "select u.email, u.full_name, c.title as course_title, x.public_code,
                to_char(x.expires_on, 'DD/MM/YYYY') as expires_on
         from (",
        expiring!(),
        ") x
         join users u on u.id = x.user_id and u.disabled_at is null
         join courses c on c.id = x.course_id
         where x.certificate_id = $1 and not x.renewing and x.expires_on >= ",
        today!()
    ))
    .bind(certificate_id)
    .fetch_optional(pool)
    .await?)
}
