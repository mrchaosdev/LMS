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
