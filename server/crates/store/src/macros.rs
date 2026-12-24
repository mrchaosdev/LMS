//! Mảnh SQL dùng chung. Quy ước: `$1` là người gọi ở mọi mảnh có kiểm quyền.

/// Mốc thời gian trong JSON, luôn là UTC.
macro_rules! utc {
    ($column:literal) => {
        concat!("to_char(", $column, " at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"')")
    };
}

/// Ngày hôm nay theo giờ Việt Nam.
macro_rules! today {
    () => {
        "(now() at time zone 'Asia/Ho_Chi_Minh')::date"
    };
}

/// Người gọi là quản trị.
macro_rules! is_admin {
    () => {
        "exists (select 1 from memberships a where a.user_id = $1 and a.role = 'admin' and a.organization_id is null)"
    };
}

/// Người gọi là quản trị, hoặc được phân vào lớp `$class` và còn đúng vai trò đó. `$extra` lọc thêm theo vai.
macro_rules! is_staff {
    ($class:literal, $extra:literal) => {
        concat!(
            "(", is_admin!(),
            " or exists (select 1 from class_staff s join memberships m",
            " on m.user_id = s.user_id and m.role = s.role and m.organization_id is null",
            " where s.user_id = $1 and s.class_id = ", $class, " ", $extra, "))"
        )
    };
}

/// `$column` chứa chuỗi `$term`, không phân biệt hoa thường và dấu. Chuỗi rỗng khớp mọi dòng.
macro_rules! contains_text {
    ($column:literal, $term:literal) => {
        concat!(
            "(", $term, " = '' or search_text(", $column, ") like '%' || replace(replace(replace(search_text(",
            $term, "), '\\', '\\\\'), '%', '\\%'), '_', '\\_') || '%')"
        )
    };
}

/// Một trang: `$filtered` chọn khóa và cột sắp xếp của mọi dòng khớp, `$order` kết thúc bằng `id`,
/// `$item` dựng JSON cho dòng `f` của trang. Tổng và dòng đọc trong cùng một câu lệnh.
macro_rules! listing {
    ($filtered:expr, $order:literal, $item:expr, $limit:literal, $offset:literal) => {
        concat!(
            "with filtered as (", $filtered, ") select jsonb_build_object(",
            "'total', (select count(*) from filtered), ",
            "'items', (select coalesce(jsonb_agg(", $item, " order by ", $order, "), '[]'::jsonb) ",
            "from (select * from filtered order by ", $order, " limit ", $limit, " offset ", $offset, ") f))"
        )
    };
}

/// Trạng thái đang có hiệu lực của điều kiện `c` cho ghi danh `e`.
macro_rules! latest_status {
    () => {
        "coalesce((select v.status::text from evidence v where v.enrollment_id = e.id and v.criterion_id = c.id
                   order by v.id desc limit 1), 'missing')"
    };
}

/// Ghi danh `e` của lớp `cl` còn điều kiện bắt buộc chưa đạt.
macro_rules! has_open_requirement {
    () => {
        concat!(
            "exists (select 1 from criteria c where c.version_id = cl.version_id and c.required and ",
            latest_status!(), " not in ('met', 'exempt'))"
        )
    };
}

/// Số điều kiện bắt buộc của ghi danh `e`, lớp `cl`: `done` đã đạt hoặc miễn, trên `total`.
macro_rules! progress {
    () => {
        concat!(
            "jsonb_build_object('total', (select count(*) from criteria c where c.version_id = cl.version_id and c.required),
               'done', (select count(*) from criteria c where c.version_id = cl.version_id and c.required and ",
            latest_status!(),
            " in ('met', 'exempt')))"
        )
    };
}

/// Mã chứng chỉ của ghi danh `e`: bản còn hiệu lực, không thì bản mới nhất.
macro_rules! certificate_code {
    () => {
        "(select t.public_code from certificates t where t.enrollment_id = e.id
          order by (t.status = 'valid') desc, t.issued_at desc limit 1)"
    };
}

/// Người đang ghi danh ở lớp `$class`, không tính người đã rút.
macro_rules! enrolled_count {
    ($class:literal) => {
        concat!("(select count(*) from enrollments ae where ae.class_id = ", $class, " and ae.withdrawn_at is null)")
    };
}

/// Chỗ doanh nghiệp giữ ở lớp `$class`: chỗ của đơn còn mở mà chưa có người đang ghi danh.
macro_rules! reserved_count {
    ($class:literal) => {
        concat!(
            "(select count(*) from orders ho join seats hs on hs.order_id = ho.id where ho.class_id = ", $class,
            " and ho.status not in ('cancelled', 'refunded') and ho.expires_on >= ", today!(),
            " and not exists (select 1 from enrollments he where he.id = hs.enrollment_id and he.withdrawn_at is null))"
        )
    };
}

/// Số chỗ đã dùng trong sĩ số lớp `$class`.
macro_rules! taken_count {
    ($class:literal) => {
        concat!("(", enrolled_count!($class), " + ", reserved_count!($class), ")")
    };
}

/// Người gọi là tài chính hoặc quản trị.
macro_rules! is_back_office {
    () => {
        "exists (select 1 from memberships b where b.user_id = $1 and b.role in ('finance', 'admin') and b.organization_id is null)"
    };
}

/// Người gọi thấy được doanh nghiệp `$organization`: tài chính, quản trị, hoặc đại diện của chính nó.
macro_rules! sees_organization {
    ($organization:literal) => {
        concat!(
            "(", is_back_office!(),
            " or exists (select 1 from memberships r where r.user_id = $1 and r.role = 'employer' and r.organization_id = ",
            $organization, "))"
        )
    };
}

/// Người gọi (`$1`) sửa được khóa `c`: quản trị, hoặc chủ khóa còn vai trò `course_owner`.
macro_rules! manages {
    () => {
        concat!(
            "(", is_admin!(),
            " or (c.owner_id = $1 and exists (select 1 from memberships o
                  where o.user_id = $1 and o.role = 'course_owner' and o.organization_id is null)))"
        )
    };
}

/// Người gọi duyệt được khóa `c` vì là chủ của khóa khác. Quản trị đã nằm trong `manages`.
macro_rules! reviews_course {
    () => {
        "(c.owner_id is distinct from $1 and exists (select 1 from memberships rv
           where rv.user_id = $1 and rv.role = 'course_owner' and rv.organization_id is null))"
    };
}

/// `Asset` của tệp `a`, còn `prefix` để `api` ký liên kết. `usedIn` đếm theo bài, bản chép không tính thêm.
macro_rules! asset_json {
    () => {
        concat!(
            "jsonb_build_object('id', a.id, 'kind', a.kind, 'fileName', a.file_name, 'mime', a.mime, 'bytes', a.bytes,
               'prefix', a.storage_prefix,
               'usedIn', (select count(distinct ul.lineage_id) from lesson_assets ua
                          join lessons ul on ul.id = ua.lesson_id where ua.asset_id = a.id),
               'createdAt', ",
            utc!("a.created_at"),
            ", 'uploadedBy', (select u.full_name from users u where u.id = a.uploaded_by))"
        )
    };
}

/// `BankQuestion` của câu `q`. `locked` theo đúng điều kiện của trigger `questions_guard`.
macro_rules! bank_question {
    () => {
        concat!(
            "jsonb_build_object('id', q.id, 'rowVersion', q.row_version, 'kind', q.kind, 'topic', q.topic,
               'difficulty', q.difficulty, 'text', coalesce(q.prompt->>'text', ''),
               'options', (select coalesce(jsonb_agg(jsonb_build_object('id', o.item->'id', 'text', o.item->'text')
                               order by o.n), '[]'::jsonb)
                           from jsonb_array_elements(q.options) with ordinality as o(item, n)),
               'answer', coalesce(q.answer_key, '[]'::jsonb), 'explanation', q.explanation,
               'retired', q.retired_at is not null,
               'locked', exists (select 1 from exam_questions lq join exams lx on lx.id = lq.exam_id
                                 join course_versions lv on lv.id = lx.version_id
                                 where lq.question_id = q.id and lv.status <> 'draft')
                         or exists (select 1 from answers an where an.question_id = q.id),
               'usedIn', (select count(distinct ux.lineage_id) from exam_questions uq
                          join exams ux on ux.id = uq.exam_id where uq.question_id = q.id),
               'createdAt', ",
            utc!("q.created_at"),
            ")"
        )
    };
}

/// Tên các khóa tiên quyết của khóa `$course` mà người `$user` chưa đạt. Đã đạt hay chưa chỉ hỏi `course_passes`.
macro_rules! missing_requirements {
    ($course:literal, $user:literal) => {
        concat!(
            "array(select rc.title from course_requirements rq join courses rc on rc.id = rq.requires_id
                   where rq.course_id = ", $course, " and not exists (select 1 from course_passes cp
                         where cp.course_id = rq.requires_id and cp.user_id = ", $user, ")
                   order by rc.title, rc.id)"
        )
    };
}

/// Chứng chỉ có hạn đang là lần đạt tốt nhất của người đó ở khóa đó; khóa đã có bản hạn lâu hơn thì không còn.
/// `renewing`: đã có ghi danh khác đang học ở khóa này.
macro_rules! expiring {
    () => {
        "select p.user_id, p.course_id, p.certificate_id, t.public_code, p.expires_on,
           exists (select 1 from enrollments ne
                   join classes nc on nc.id = ne.class_id
                   join course_versions nv on nv.id = nc.version_id
                   where ne.user_id = p.user_id and nv.course_id = p.course_id and ne.id <> p.enrollment_id
                     and ne.withdrawn_at is null and nc.cancelled_at is null
                     and (ne.expires_at is null or ne.expires_at > now())
                     and not exists (select 1 from decisions nd where nd.enrollment_id = ne.id)) as renewing
         from course_passes p
         join certificates t on t.id = p.certificate_id and t.status = 'valid'
         where p.expires_on is not null and not exists (select 1 from course_passes q
           where q.user_id = p.user_id and q.course_id = p.course_id and q.enrollment_id <> p.enrollment_id
             and (coalesce(q.expires_on, 'infinity'::date), q.enrollment_id) > (p.expires_on, p.enrollment_id))"
    };
}
