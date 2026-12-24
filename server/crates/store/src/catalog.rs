//! Danh mục công khai. Chỉ khóa đã lên danh mục; không email, không số chỗ chính xác.
//! Mỗi trang là một câu lệnh, không truy vấn thêm theo từng dòng.
use serde_json::Value;
use sqlx::PgPool;
use time::Date;

use crate::{Paging, StoreError};

/// Lớp `cl` thuộc khóa `co`.
macro_rules! class_of_course {
    () => {
        "cl.version_id in (select cv.id from course_versions cv where cv.course_id = co.id)"
    };
}

/// Lớp `cl` còn nhận người theo lịch: lớp theo lịch chưa khai giảng, lớp tự học chưa hết hạn ghi danh.
macro_rules! class_open {
    () => {
        concat!(
            "cl.cancelled_at is null and case when cl.kind = 'scheduled' then cl.starts_on > ", today!(),
            " else cl.ends_on >= ", today!(), " end"
        )
    };
}

macro_rules! seats_left {
    () => {
        concat!("(cl.capacity - ", taken_count!("cl.id"), ")")
    };
}

/// Phiên bản đã xuất bản mới nhất của khóa `co`.
macro_rules! latest_version {
    () => {
        "(select v.id from course_versions v where v.course_id = co.id and v.status = 'published'
          order by v.number desc limit 1)"
    };
}

macro_rules! learner_count {
    () => {
        concat!(
            "(select count(distinct en.user_id) from enrollments en join classes cl on cl.id = en.class_id where ",
            class_of_course!(), " and en.withdrawn_at is null)"
        )
    };
}

/// `CatalogClass` của lớp `cl`, khóa `co`.
macro_rules! class_json {
    () => {
        concat!(
            "jsonb_build_object('classId', cl.id, 'courseSlug', co.slug, 'courseTitle', co.title, 'field', co.field,
               'kind', cl.kind, 'startsOn', cl.starts_on, 'endsOn', cl.ends_on,
               'venue', (select t.venue from class_sessions t where t.class_id = cl.id
                         order by t.starts_at, t.id limit 1),
               'seats', case when ", seats_left!(), " <= 0 then 'full' when ", seats_left!(),
            " <= 5 then 'few' else 'open' end)"
        )
    };
}

/// `CourseCard` của khóa `co`.
macro_rules! card_json {
    () => {
        concat!(
            "jsonb_build_object('slug', co.slug, 'code', co.code, 'title', co.title, 'summary', co.summary,
               'field', co.field, 'level', co.level, 'hours', co.hours, 'priceVnd', co.price_vnd,
               'lessons', (select count(*) from lessons l where l.version_id = ", latest_version!(), "),
               'modes', (select coalesce(jsonb_agg(distinct cl.kind), '[]'::jsonb) from classes cl where ",
            class_of_course!(), " and ", class_open!(), "),
               'learners', ", learner_count!(), ",
               'next', (select ", class_json!(), " from classes cl where ", class_of_course!(),
            " and cl.cancelled_at is null and cl.kind = 'scheduled' and cl.starts_on > ", today!(), " and ", seats_left!(),
            " > 0 order by cl.starts_on, cl.id limit 1))"
        )
    };
}

/// Bộ lọc theo hợp đồng; `sort` là `popular`, `soonest`, `newest` hoặc `price`.
pub struct CourseFilter<'a> {
    pub term: &'a str,
    pub field: Option<&'a str>,
    pub level: Option<&'a str>,
    pub mode: Option<&'a str>,
    pub sort: &'a str,
}

pub async fn courses(pool: &PgPool, filter: &CourseFilter<'_>, page: Paging) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select co.id, case $5
               when 'popular' then -", learner_count!(), "
               when 'soonest' then coalesce((select min(cl.starts_on) from classes cl where ", class_of_course!(),
            " and cl.cancelled_at is null and cl.kind = 'scheduled' and cl.starts_on > ", today!(), " and ", seats_left!(),
            " > 0) - date '2000-01-01', 2147483647)::bigint
               when 'newest' then -(extract(epoch from co.listed_at) * 1000000)::bigint
               else coalesce(co.price_vnd, 9223372036854775807) end as rank
             from courses co
             where co.listed_at is not null and ",
            contains_text!("co.title || ' ' || co.code || ' ' || co.summary", "$1"),
            " and ($2::text is null or co.field::text = $2)
              and ($3::text is null or co.level::text = $3)
              and ($4::text is null or exists (select 1 from classes cl where ",
            class_of_course!(), " and cl.kind::text = $4 and ", class_open!(), "))"
        ),
        "rank, id",
        concat!("(select ", card_json!(), " from courses co where co.id = f.id)"),
        "$6",
        "$7"
    ))
    .bind(filter.term)
    .bind(filter.field)
    .bind(filter.level)
    .bind(filter.mode)
    .bind(filter.sort)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}

/// Đủ mọi lĩnh vực, kể cả lĩnh vực chưa có khóa.
pub async fn fields(pool: &PgPool) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(
        "select jsonb_agg(jsonb_build_object('field', x.field,
                  'count', (select count(*) from courses c where c.field = x.field and c.listed_at is not null))
                order by x.field)
         from unnest(enum_range(null::course_field)) as x(field)",
    )
    .fetch_one(pool)
    .await?)
}

/// `CourseDetail`. Khóa chưa lên danh mục thì `NotFound`.
pub async fn course(pool: &PgPool, slug: &str) -> Result<Value, StoreError> {
    sqlx::query_scalar(concat!(
        "select ", card_json!(), " || jsonb_build_object(
           'outcomes', co.outcomes, 'audience', co.audience, 'prerequisites', co.prerequisites,
           'validityMonths', co.validity_months,
           'chapters', (select coalesce(jsonb_agg(jsonb_build_object('title', ch.chapter, 'lessons', ch.lessons)
                                                  order by ch.first), '[]'::jsonb)
                        from (select l.chapter, min(l.position) as first,
                                     jsonb_agg(jsonb_build_object('title', l.title, 'minutes', l.minutes,
                                               'required', l.required) order by l.position) as lessons
                              from lessons l where l.version_id = ", latest_version!(), " group by l.chapter) ch),
           'requirements', (select coalesce(jsonb_agg(jsonb_build_object('label', c.label, 'kind', c.kind)
                                                      order by c.position), '[]'::jsonb)
                            from criteria c where c.version_id = ", latest_version!(), " and c.required),
           'exam', (select jsonb_build_object('durationMinutes', x.duration_minutes, 'passPercent', x.pass_percent,
                           'maxAttempts', x.max_attempts)
                    from exams x where x.version_id = ", latest_version!(), "
                    order by exists (select 1 from criteria c where c.version_id = x.version_id and c.kind = 'exam'
                                     and c.config->>'examId' = x.id::text) desc, x.title, x.id limit 1),
           'instructors', (select coalesce(jsonb_agg(jsonb_build_object('fullName', u.full_name,
                              'headline', p.headline, 'bio', p.bio) order by i.position, u.id), '[]'::jsonb)
                           from course_instructors i
                           join instructor_profiles p on p.user_id = i.user_id
                           join users u on u.id = p.user_id and u.disabled_at is null
                           where i.course_id = co.id),
           'classes', (select coalesce(jsonb_agg(u.item order by u.day, u.id), '[]'::jsonb)
                       from (select cl.id, greatest(cl.starts_on, ", today!(), ") as day, ", class_json!(), " as item
                             from classes cl where ", class_of_course!(), " and ", class_open!(), "
                             order by day, cl.id limit 20) u),
           'related', (select coalesce(jsonb_agg(r.item order by r.same desc, r.listed_at desc, r.id), '[]'::jsonb)
                       from (select other.id, other.listed_at, other.field = co.field as same,
                                    (select ", card_json!(), " from courses co where co.id = other.id) as item
                             from courses other
                             where (other.field = co.field or other.level = co.level) and other.id <> co.id and other.listed_at is not null
                             order by same desc, other.listed_at desc, other.id limit 3) r))
         from courses co where co.slug = $1 and co.listed_at is not null"
    ))
    .bind(slug)
    .fetch_optional(pool)
    .await?
    .ok_or(StoreError::NotFound)
}

/// Lịch khai giảng của khóa trên danh mục, gần nhất trước. `month` là ngày đầu tháng cần xem.
pub async fn classes(
    pool: &PgPool,
    term: &str,
    field: Option<&str>,
    month: Option<Date>,
    page: Paging,
) -> Result<Value, StoreError> {
    Ok(sqlx::query_scalar(listing!(
        concat!(
            "select cl.id, co.id as course_id, greatest(cl.starts_on, ", today!(), ") as day
             from courses co
             join course_versions v on v.course_id = co.id
             join classes cl on cl.version_id = v.id
             where co.listed_at is not null and cl.kind = 'scheduled' and ", class_open!(), " and ",
            contains_text!(
                "co.title || ' ' || co.code || ' ' || coalesce((select string_agg(t.venue, ' ') from class_sessions t where t.class_id = cl.id), '')",
                "$1"
            ),
            " and ($2::text is null or co.field::text = $2)
              and ($3::date is null or (cl.starts_on >= $3 and cl.starts_on < $3::date + interval '1 month'))"
        ),
        "day, id",
        concat!(
            "(select ", class_json!(), " from classes cl, courses co where cl.id = f.id and co.id = f.course_id)"
        ),
        "$4",
        "$5"
    ))
    .bind(term)
    .bind(field)
    .bind(month)
    .bind(page.limit)
    .bind(page.offset)
    .fetch_one(pool)
    .await?)
}
