-- GĐ1: đăng nhập, xác thực hai lớp, giới hạn tần suất, công bố.
alter table users add column mfa_enabled_at timestamptz;
-- Bước TOTP đã dùng gần nhất, để một mã không dùng được hai lần.
alter table users add column mfa_last_step bigint not null default 0;

-- Đặt mật khẩu lần đầu và quên mật khẩu. Token sinh lúc gửi thư, ở đây chỉ có SHA-256.
create table password_tokens (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  user_id uuid not null references users on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz
);
create index password_tokens_user_idx on password_tokens (user_id);

-- Khóa là băm của mục đích cộng email hoặc IP, không lưu giá trị gốc.
create table rate_limits (
  key bytea primary key check (octet_length(key) = 32),
  window_start timestamptz not null default now(),
  hits int not null default 1 check (hits > 0)
);

-- Người ghi kết quả thực hành không tự công bố kết quả đó. Chỉ thêm, không sửa quyết định đã công bố.
create function guard_decision() returns trigger language plpgsql as $$
begin
  if exists (select 1 from evidence_current ec join criteria c on c.id = ec.criterion_id
             where ec.enrollment_id = new.enrollment_id and c.kind = 'practical'
               and ec.status <> 'missing' and ec.recorded_by = new.released_by) then
    raise exception 'Người ghi thực hành không tự công bố' using errcode = 'LM007';
  end if;
  if new.passed and exists (
    select 1 from enrollments e join classes cl on cl.id = e.class_id
    join criteria c on c.version_id = cl.version_id and c.required
    left join evidence_current ec on ec.enrollment_id = e.id and ec.criterion_id = c.id
    where e.id = new.enrollment_id and coalesce(ec.status, 'missing') not in ('met', 'exempt')) then
    raise exception 'Còn điều kiện chưa đạt' using errcode = 'LM008';
  end if;
  return new;
end $$;
create trigger decisions_guard before insert on decisions
  for each row execute function guard_decision();
create trigger decisions_append_only before update or delete on decisions
  for each row execute function reject_change();

-- Bằng chứng phải thuộc đúng phiên bản khóa học của lớp.
create function guard_evidence() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from enrollments e join classes cl on cl.id = e.class_id
                 join criteria c on c.version_id = cl.version_id
                 where e.id = new.enrollment_id and c.id = new.criterion_id) then
    raise exception 'Điều kiện không thuộc khóa học này' using errcode = 'LM009';
  end if;
  if exists (select 1 from decisions where enrollment_id = new.enrollment_id) then
    raise exception 'Kết quả đã công bố' using errcode = 'LM010';
  end if;
  return new;
end $$;
create trigger evidence_guard before insert on evidence
  for each row execute function guard_evidence();

-- Lớp tự học: hạn tính riêng cho từng người. Với loại này starts_on và ends_on là thời gian nhận ghi danh.
create type class_kind as enum ('scheduled', 'self_paced');
alter table classes add column kind class_kind not null default 'scheduled';
alter table classes add column access_days int check (access_days between 1 and 1095);
alter table classes add constraint classes_access_days_kind check ((kind = 'self_paced') = (access_days is not null));
-- Null nghĩa là không có hạn riêng (lớp theo lịch).
alter table enrollments add column expires_at timestamptz;

create function set_enrollment_expiry() returns trigger language plpgsql as $$
begin
  if new.expires_at is null then
    select now() + make_interval(days => access_days) into new.expires_at from classes where id = new.class_id;
  end if;
  return new;
end $$;
create trigger enrollments_set_expiry before insert on enrollments
  for each row execute function set_enrollment_expiry();

-- Hết hạn thì không bắt đầu lượt thi mới và không lưu tiến độ bài học. Lượt thi đang mở vẫn làm nốt.
create function guard_enrollment_open() returns trigger language plpgsql as $$
begin
  if exists (select 1 from enrollments where id = new.enrollment_id and expires_at < now()) then
    raise exception 'Đã hết hạn học' using errcode = 'LM013';
  end if;
  return new;
end $$;
create trigger attempts_enrollment_open before insert on attempts
  for each row execute function guard_enrollment_open();
create trigger scorm_enrollment_open before insert or update on scorm_states
  for each row execute function guard_enrollment_open();

-- Chấm tự luận: ai chấm, lúc nào.
alter table attempts add column graded_by uuid references users;
alter table attempts add column graded_at timestamptz;
create index attempts_grading_idx on attempts (submitted_at) where status = 'submitted';
