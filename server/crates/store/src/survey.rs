//! Khảo sát ẩn danh. `survey_receipts` biết ai đã trả lời, `survey_answers` không trỏ tới người nào.
//! Việc trả lời cố ý không ghi nhật ký: giờ ghi nhật ký ghép được người với nội dung.
use serde_json::Value;
use sqlx::{PgConnection, PgPool};
use uuid::Uuid;

use crate::{Paging, StoreError, jobs};

/// Ghi danh `e` của lớp `cl` đã mở khảo sát: đã công bố hoặc lớp đã kết thúc.
macro_rules! survey_open {
    () => {
        concat!(
            "(e.withdrawn_at is null and cl.cancelled_at is null
              and (cl.ends_on < ", today!(), " or exists (select 1 from decisions d where d.enrollment_id = e.id)))"
        )
    };
}

/// Trả (đã mở, đã trả lời) cho ghi danh của chính người gọi.
async fn state_of(db: &mut PgConnection, user_id: Uuid, enrollment_id: Uuid) -> Result<(bool, bool), StoreError> {
    sqlx::query_as(concat!(
        "select ",
        survey_open!(),
        ", exists (select 1 from survey_receipts r where r.enrollment_id = e.id and r.answered_on is not null)
         from enrollments e join classes cl on cl.id = e.class_id
         where e.id = $2 and e.user_id = $1 and e.withdrawn_at is null"
    ))
    .bind(user_id)
    .bind(enrollment_id)
    .fetch_optional(db)
    .await?
    .ok_or(StoreError::NotFound)
}

pub async fn state(pool: &PgPool, user_id: Uuid, enrollment_id: Uuid) -> Result<(bool, bool), StoreError> {
    state_of(&mut *pool.acquire().await?, user_id, enrollment_id).await
}

/// Đã qua kiểm khoảng giá trị ở `api`.
pub struct Answer {
    pub content: i32,
    pub instructor: i32,
    pub organisation: i32,
    pub usefulness: i32,
    pub recommend: i32,
    pub comment: String,
}

/// Một lần cho mỗi ghi danh; đã trả lời hoặc chưa mở thì `Conflict`.
pub async fn answer(pool: &PgPool, user_id: Uuid, enrollment_id: Uuid, answer: &Answer) -> Result<(), StoreError> {
    let mut tx = pool.begin().await?;
    let (open, _) = state_of(&mut tx, user_id, enrollment_id).await?;
    if !open {
        return Err(StoreError::Conflict);
    }
    // Hai lần gửi song song: chỉ một lần đổi được dòng.
    let first = sqlx::query(concat!(
        "insert into survey_receipts (enrollment_id, answered_on) values ($1, ",
        today!(),
        ") on conflict (enrollment_id) do update set answered_on = excluded.answered_on
           where survey_receipts.answered_on is null"
    ))
    .bind(enrollment_id)
    .execute(&mut *tx)
    .await?
    .rows_affected();
    if first == 0 {
        return Err(StoreError::Conflict);
    }
    sqlx::query(
        "insert into survey_answers (class_id, content, instructor, organisation, usefulness, recommend, comment)
         select class_id, $2, $3, $4, $5, $6, $7 from enrollments where id = $1",
    )
    .bind(enrollment_id)
    .bind(answer.content)
    .bind(answer.instructor)
    .bind(answer.organisation)
    .bind(answer.usefulness)
    .bind(answer.recommend)
    .bind(&answer.comment)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}

/// Dưới ngưỡng này không có điểm trung bình và nhận xét, để không đoán được người viết.
const MIN_ANSWERS: i64 = 5;

/// Nhân sự của lớp và chủ khóa. Nhận xét xếp theo một thứ tự ngẫu nhiên cố định.
pub async fn results(pool: &PgPool, actor: Uuid, class_id: Uuid, page: Paging) -> Result<Value, StoreError> {
    let allowed: bool = sqlx::query_scalar(concat!(
        "select exists (select 1 from classes cl join course_versions v on v.id = cl.version_id
                        join courses c on c.id = v.course_id where cl.id = $2 and (",
        is_staff!("cl.id", ""),
        " or ",
        manages!(),
        "))"
    ))
    .bind(actor)
    .bind(class_id)
    .fetch_one(pool)
    .await?;
    if !allowed {
        return Err(StoreError::NotFound);
    }
    let summary: Value = sqlx::query_scalar(concat!(
        "select jsonb_build_object(
           'invited', (select count(*) from enrollments e join classes cl on cl.id = e.class_id
                       where cl.id = $1 and ",
        survey_open!(),
        "),
           'answered', count(*),
           'averages', case when count(*) >= $2 then jsonb_build_object(
               'content', round(avg(a.content), 2), 'instructor', round(avg(a.instructor), 2),
               'organisation', round(avg(a.organisation), 2), 'usefulness', round(avg(a.usefulness), 2),
               'recommend', round(avg(a.recommend), 2)) end)
         from survey_answers a where a.class_id = $1"
    ))
    .bind(class_id)
    .bind(MIN_ANSWERS)
    .fetch_one(pool)
    .await?;
    let comments: Value = sqlx::query_scalar(listing!(
        "select a.id, a.comment from survey_answers a where a.class_id = $1 and btrim(a.comment) <> ''
           and (select count(*) from survey_answers n where n.class_id = $1) >= $2",
        "md5(id::text), id",
        "f.comment",
        "$3",
        "$4"
    ))
    .bind(class_id)
    .bind(MIN_ANSWERS)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?;
    let mut results = summary;
    results["comments"] = comments;
    Ok(results)
}

/// Thư nhắc ở ngày thứ 3 và thứ 10 sau khi mở; lỡ cả hai thì chỉ gửi một. Mở quá 30 ngày thì thôi.
/// Trả số thư đã xếp.
pub async fn enqueue_reminders(pool: &PgPool) -> Result<u64, StoreError> {
    let queued = sqlx::query(concat!(
        "with open as (
           select e.id, ",
        today!(),
        " - least((select (d.released_at at time zone 'Asia/Ho_Chi_Minh')::date from decisions d
                        where d.enrollment_id = e.id), cl.ends_on + 1) as age
           from enrollments e
           join classes cl on cl.id = e.class_id
           join users u on u.id = e.user_id and u.disabled_at is null
           where ",
        survey_open!(),
        "),
         marked as (
           insert into survey_receipts (enrollment_id, reminders, reminded_at)
           select o.id, case when o.age >= 10 then 2 else 1 end, now() from open o where o.age between 3 and 30
           on conflict (enrollment_id) do update set reminders = excluded.reminders, reminded_at = now()
             where survey_receipts.answered_on is null and survey_receipts.reminders < excluded.reminders
           returning enrollment_id, reminders),
         logged as (
           insert into audit_log (action, entity, entity_id, detail)
           select 'survey.reminded', 'enrollment', m.enrollment_id::text,
                  jsonb_build_object('reminder', m.reminders) from marked m)
         insert into jobs (kind, payload)
         select $1, jsonb_build_object('enrollment_id', m.enrollment_id) from marked m"
    ))
    .bind(jobs::SURVEY_REMINDER)
    .execute(pool)
    .await?
    .rows_affected();
    Ok(queued)
}

#[derive(sqlx::FromRow)]
pub struct Notice {
    pub email: String,
    pub full_name: String,
    pub class_title: String,
}

/// `None` khi đã trả lời hoặc khảo sát không còn mở.
pub async fn notice(pool: &PgPool, enrollment_id: Uuid) -> Result<Option<Notice>, StoreError> {
    Ok(sqlx::query_as(concat!(
        "select u.email, u.full_name, cl.title as class_title
         from enrollments e
         join classes cl on cl.id = e.class_id
         join users u on u.id = e.user_id and u.disabled_at is null
         where e.id = $1 and ",
        survey_open!(),
        " and not exists (select 1 from survey_receipts r
                          where r.enrollment_id = e.id and r.answered_on is not null)"
    ))
    .bind(enrollment_id)
    .fetch_optional(pool)
    .await?)
}
