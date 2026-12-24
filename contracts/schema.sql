-- LMS: lược đồ PostgreSQL 16. Nguồn sự thật cho dữ liệu.
-- Chỉ phiên chính được sửa, ở bước `contract`. Thời gian lưu UTC, tiền là số nguyên VND.
-- Ký hiệu [GDx] cho biết giai đoạn bắt đầu dùng bảng.

create type role_kind        as enum ('learner','instructor','coordinator','course_owner','employer','finance','admin');
create type version_status   as enum ('draft','in_review','published','archived');
create type criterion_kind   as enum ('lessons','attendance','practical','exam','manual');
create type evidence_status  as enum ('met','missing','failed','exempt');
create type attempt_status   as enum ('in_progress','submitted','graded');
create type question_kind    as enum ('single','multiple','written');
create type seat_state       as enum ('unassigned','invited','learning','completed');
create type order_status     as enum ('quoted','confirmed','paid','cancelled','refunded');
create type payment_status   as enum ('received','matched','refunded');
create type cert_status      as enum ('valid','withdrawn','replaced');
create type class_kind       as enum ('scheduled','self_paced');

-- ---------- Tài khoản [GD0: users, sessions] [GD1: còn lại]
create table organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  tax_code text unique,
  created_at timestamptz not null default now()
);
create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null check (position('@' in email) > 1),
  full_name text not null check (btrim(full_name) <> ''),
  password_hash text,
  mfa_secret_encrypted bytea,
  disabled_at timestamptz,
  created_at timestamptz not null default now(),
  mfa_enabled_at timestamptz,
  -- Bước TOTP đã dùng gần nhất, để một mã không dùng được hai lần.
  mfa_last_step bigint not null default 0
);
create unique index users_email_key on users (lower(email));
-- organization_id null nghĩa là vai trò nội bộ TÜV NORD.
create table memberships (
  user_id uuid not null references users on delete cascade,
  organization_id uuid references organizations on delete cascade,
  role role_kind not null,
  unique nulls not distinct (user_id, organization_id, role),
  check (role <> 'employer' or organization_id is not null),
  check (role in ('employer','learner') or organization_id is null)
);
-- Chỉ lưu SHA-256 của token, không lưu token.
create table sessions (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  user_id uuid not null references users on delete cascade,
  mfa_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index sessions_user_idx on sessions (user_id);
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

-- ---------- Nội dung [GD0: tối thiểu] [GD3: soạn bài]
create table courses (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null,
  owner_id uuid references users,
  created_at timestamptz not null default now()
);
create table course_versions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses,
  number int not null check (number > 0),
  status version_status not null default 'draft',
  published_at timestamptz,
  published_by uuid references users,
  unique (course_id, number),
  check ((status in ('published','archived')) = (published_at is not null))
);
create table scorm_packages (
  id uuid primary key default gen_random_uuid(),
  sha256 bytea not null unique check (octet_length(sha256) = 32),
  title text not null,
  storage_prefix text not null unique,
  launch_href text not null,
  unpacked_bytes bigint not null check (unpacked_bytes > 0),
  uploaded_by uuid not null references users,
  created_at timestamptz not null default now()
);
create table lessons (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references course_versions,
  chapter text not null,
  position int not null check (position > 0),
  title text not null,
  required boolean not null default true,
  -- Bài tự soạn: mảng khối {id, type, data}. Bài SCORM: trỏ tới gói.
  blocks jsonb,
  scorm_package_id uuid references scorm_packages,
  row_version int not null default 1,
  unique (version_id, position) deferrable initially deferred,
  check (num_nonnulls(blocks, scorm_package_id) = 1),
  check (blocks is null or jsonb_typeof(blocks) = 'array')
);
create table criteria (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references course_versions,
  position int not null,
  label text not null,
  kind criterion_kind not null,
  required boolean not null default true,
  config jsonb not null default '{}',
  unique (version_id, position)
);

-- ---------- Lớp và bằng chứng [GD1]
create table classes (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references course_versions,
  code text not null unique,
  title text not null,
  capacity int not null check (capacity > 0),
  starts_on date not null,
  ends_on date not null,
  -- Lớp tự học: hạn tính riêng từng người; starts_on và ends_on là thời gian nhận ghi danh.
  kind class_kind not null default 'scheduled',
  access_days int check (access_days between 1 and 1095),
  check (ends_on >= starts_on),
  constraint classes_access_days_kind check ((kind = 'self_paced') = (access_days is not null))
);
create table class_staff (
  class_id uuid not null references classes on delete cascade,
  user_id uuid not null references users,
  role role_kind not null check (role in ('instructor','coordinator')),
  primary key (class_id, user_id, role)
);
create table enrollments (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes,
  user_id uuid not null references users,
  organization_id uuid references organizations,
  created_at timestamptz not null default now(),
  -- Null nghĩa là không có hạn riêng (lớp theo lịch).
  expires_at timestamptz,
  unique (class_id, user_id)
);
create index enrollments_user_idx on enrollments (user_id);
create index enrollments_org_idx on enrollments (organization_id);
create table class_sessions (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  venue text,
  join_url text,
  check (ends_at > starts_at)
);
create table attendance (
  session_id uuid not null references class_sessions,
  enrollment_id uuid not null references enrollments,
  present boolean not null,
  recorded_by uuid not null references users,
  recorded_at timestamptz not null default now(),
  primary key (session_id, enrollment_id)
);
-- Chỉ thêm. Sửa bằng cách thêm dòng mới; dòng mới nhất có hiệu lực.
create table evidence (
  id bigint generated always as identity primary key,
  enrollment_id uuid not null references enrollments,
  criterion_id uuid not null references criteria,
  status evidence_status not null,
  detail jsonb not null default '{}',
  reason text,
  recorded_by uuid references users,
  recorded_at timestamptz not null default now(),
  check (status <> 'exempt' or (btrim(coalesce(reason,'')) <> '' and recorded_by is not null))
);
create index evidence_latest_idx on evidence (enrollment_id, criterion_id, id desc);
create view evidence_current as
  select distinct on (enrollment_id, criterion_id) *
  from evidence order by enrollment_id, criterion_id, id desc;
create table decisions (
  enrollment_id uuid primary key references enrollments,
  passed boolean not null,
  released_by uuid not null references users,
  released_at timestamptz not null default now()
);

-- ---------- Thi [GD0]
create table exams (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references course_versions,
  title text not null,
  duration_minutes int not null check (duration_minutes between 1 and 480),
  pass_percent int not null check (pass_percent between 1 and 100),
  max_attempts int not null default 1 check (max_attempts > 0)
);
create table questions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses,
  kind question_kind not null,
  topic text not null,
  difficulty int not null check (difficulty between 1 and 5),
  prompt jsonb not null,
  options jsonb not null default '[]',
  answer_key jsonb,
  retired_at timestamptz,
  check ((kind = 'written') = (answer_key is null))
);
create table exam_questions (
  exam_id uuid not null references exams on delete cascade,
  question_id uuid not null references questions,
  position int not null,
  points int not null check (points > 0),
  primary key (exam_id, question_id),
  unique (exam_id, position)
);
create table attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references exams,
  enrollment_id uuid not null references enrollments,
  number int not null check (number > 0),
  status attempt_status not null default 'in_progress',
  started_at timestamptz not null default now(),
  deadline_at timestamptz not null,
  submitted_at timestamptz,
  auto_submitted boolean not null default false,
  score int,
  max_score int not null check (max_score > 0),
  graded_by uuid references users,
  graded_at timestamptz,
  unique (exam_id, enrollment_id, number),
  check (deadline_at > started_at),
  check ((status = 'in_progress') = (submitted_at is null)),
  check ((status = 'graded') = (score is not null)),
  check (score between 0 and max_score)
);
create unique index attempts_one_open on attempts (exam_id, enrollment_id) where status = 'in_progress';
create index attempts_expiry_idx on attempts (deadline_at) where status = 'in_progress';
create index attempts_grading_idx on attempts (submitted_at) where status = 'submitted';
-- Chụp câu hỏi lúc bắt đầu, để sửa ngân hàng đề không đổi bài đang thi.
create table attempt_questions (
  attempt_id uuid not null references attempts on delete cascade,
  question_id uuid not null references questions,
  position int not null,
  points int not null check (points > 0),
  kind question_kind not null,
  prompt jsonb not null,
  options jsonb not null,
  answer_key jsonb,
  primary key (attempt_id, question_id),
  unique (attempt_id, position)
);
create table answers (
  attempt_id uuid not null,
  question_id uuid not null,
  revision int not null check (revision > 0),
  value jsonb not null,
  saved_at timestamptz not null default now(),
  points int check (points >= 0),
  primary key (attempt_id, question_id),
  foreign key (attempt_id, question_id) references attempt_questions on delete cascade
);

-- ---------- SCORM 1.2 [GD0]
create table scorm_states (
  enrollment_id uuid not null references enrollments,
  lesson_id uuid not null references lessons,
  sequence bigint not null check (sequence > 0),
  lesson_status text not null check (lesson_status in
    ('passed','completed','failed','incomplete','browsed','not attempted')),
  lesson_location text not null default '' check (length(lesson_location) <= 1000),
  -- Chuẩn 1.2 giới hạn 4096 ký tự; nhiều gói thực tế vượt, nên nới có kiểm soát.
  suspend_data text not null default '' check (length(suspend_data) <= 65536),
  practice_score numeric(5,2) check (practice_score between 0 and 100),
  total_seconds int not null default 0 check (total_seconds >= 0),
  updated_at timestamptz not null default now(),
  primary key (enrollment_id, lesson_id)
);

-- ---------- Bán hàng [GD2] [GD4: payments]
create table orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique,
  organization_id uuid references organizations,
  buyer_id uuid not null references users,
  class_id uuid not null references classes,
  seats_total int not null check (seats_total between 1 and 5000),
  unit_price_vnd bigint not null check (unit_price_vnd >= 0),
  status order_status not null default 'quoted',
  expires_on date not null,
  created_at timestamptz not null default now(),
  check (organization_id is not null or seats_total = 1)
);
-- Mỗi chỗ là một dòng, nên tổng trạng thái luôn bằng số chỗ đã mua.
create table seats (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders,
  position int not null,
  state seat_state not null default 'unassigned',
  assignee_email text,
  assignee_name text,
  enrollment_id uuid unique references enrollments,
  updated_at timestamptz not null default now(),
  unique (order_id, position),
  check ((state = 'unassigned') = (assignee_email is null)),
  check (state not in ('learning','completed') or enrollment_id is not null)
);
create unique index seats_assignee_key on seats (order_id, lower(assignee_email));
create table invitations (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  seat_id uuid not null references seats,
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz
);
create table payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders,
  provider text not null,
  provider_ref text not null,
  amount_vnd bigint not null check (amount_vnd > 0),
  status payment_status not null default 'received',
  received_at timestamptz not null default now(),
  unique (provider, provider_ref),
  check (status = 'received' or order_id is not null)
);

-- ---------- Chứng chỉ [GD1]
create table certificates (
  id uuid primary key default gen_random_uuid(),
  public_code text not null unique check (length(public_code) >= 20),
  enrollment_id uuid not null references enrollments,
  issued_by uuid not null references users,
  issued_at timestamptz not null default now(),
  expires_on date,
  status cert_status not null default 'valid',
  replaced_by uuid references certificates,
  status_reason text,
  check ((status = 'replaced') = (replaced_by is not null)),
  check (status = 'valid' or btrim(coalesce(status_reason,'')) <> '')
);
create unique index certificates_one_valid on certificates (enrollment_id) where status = 'valid';

-- ---------- Hệ thống [GD0]
create table jobs (
  id bigint generated always as identity primary key,
  kind text not null,
  payload jsonb not null,
  run_at timestamptz not null default now(),
  tries int not null default 0,
  locked_until timestamptz,
  done_at timestamptz,
  last_error text
);
create index jobs_ready_idx on jobs (run_at) where done_at is null;
create table idempotency_keys (
  user_id uuid not null references users on delete cascade,
  key uuid not null,
  request_hash bytea not null,
  status_code int not null,
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
create table audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid references users,
  organization_id uuid references organizations,
  action text not null,
  entity text not null,
  entity_id text not null,
  detail jsonb not null default '{}'
);
create index audit_entity_idx on audit_log (entity, entity_id, id desc);

-- ---------- Luật giữ ở database, để lỗi code không phá được
create function reject_change() returns trigger language plpgsql as $$
begin
  raise exception '% chỉ cho thêm mới', tg_table_name using errcode = 'LM001';
end $$;
create trigger audit_append_only before update or delete on audit_log
  for each row execute function reject_change();
create trigger audit_no_truncate before truncate on audit_log
  for each statement execute function reject_change();
create trigger evidence_append_only before update or delete on evidence
  for each row execute function reject_change();

-- Bản đang chờ duyệt cũng khóa: người duyệt phải xuất bản đúng thứ đã đọc.
create function guard_published_content() returns trigger language plpgsql as $$
declare v uuid := case when tg_op = 'DELETE' then old.version_id else new.version_id end;
declare s version_status;
begin
  select status into s from course_versions
   where status <> 'draft' and id in (v, case when tg_op = 'INSERT' then v else old.version_id end) limit 1;
  if s = 'in_review' then
    raise exception 'Phiên bản đang chờ duyệt' using errcode = 'LM015';
  elsif s is not null then
    raise exception 'Phiên bản đã xuất bản không sửa được' using errcode = 'LM002';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger lessons_guard before insert or update or delete on lessons
  for each row execute function guard_published_content();
create trigger criteria_guard before insert or update or delete on criteria
  for each row execute function guard_published_content();

create function guard_version_status() returns trigger language plpgsql as $$
begin
  if old.status = 'archived' or (old.status = 'published' and new.status <> 'archived') then
    raise exception 'Không thể mở lại phiên bản đã xuất bản' using errcode = 'LM002';
  end if;
  return new;
end $$;
create trigger versions_guard before update on course_versions
  for each row execute function guard_version_status();

-- Khóa chia sẻ lượt thi: lệnh nộp (khóa độc quyền) và lệnh lưu không chen nhau.
-- Cho trễ 5 giây để bù độ trễ mạng. Chấm điểm chỉ đổi cột points nên không bị chặn.
create function guard_answer() returns trigger language plpgsql as $$
declare a attempts;
begin
  if tg_op = 'UPDATE' and new.value = old.value and new.revision = old.revision then
    return new;
  end if;
  select * into a from attempts where id = new.attempt_id for share;
  if a.status <> 'in_progress' then
    raise exception 'Bài đã nộp' using errcode = 'LM003';
  end if;
  if clock_timestamp() > a.deadline_at + interval '5 seconds' then
    raise exception 'Đã hết giờ' using errcode = 'LM004';
  end if;
  return new;
end $$;
create trigger answers_guard before insert or update on answers
  for each row execute function guard_answer();

create function make_seats() returns trigger language plpgsql as $$
begin
  insert into seats (order_id, position) select new.id, g from generate_series(1, new.seats_total) g;
  return null;
end $$;
create trigger orders_make_seats after insert on orders
  for each row execute function make_seats();
create function guard_seats_total() returns trigger language plpgsql as $$
begin
  if new.seats_total <> old.seats_total then
    raise exception 'Mua thêm chỗ bằng đơn mới' using errcode = 'LM005';
  end if;
  return new;
end $$;
create trigger orders_fixed_total before update on orders
  for each row execute function guard_seats_total();

create function guard_certificate() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from decisions where enrollment_id = new.enrollment_id and passed) then
    raise exception 'Chưa có quyết định đạt' using errcode = 'LM006';
  end if;
  return new;
end $$;
create trigger certificates_need_decision before insert on certificates
  for each row execute function guard_certificate();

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

-- Tìm tiếng Việt không phân biệt hoa thường và dấu.
create extension if not exists unaccent with schema public;
create extension if not exists pg_trgm with schema public;
-- unaccent() chỉ là stable; ghim từ điển để dùng được trong chỉ mục.
create function search_text(value text) returns text
language sql immutable strict parallel safe
as $$ select lower(public.unaccent('public.unaccent'::regdictionary, value)) $$;
create index users_search_idx on users using gin (search_text(full_name || ' ' || email) gin_trgm_ops);
create index classes_search_idx on classes using gin (search_text(code || ' ' || title) gin_trgm_ops);
create index audit_at_idx on audit_log (at desc, id desc);

-- Danh mục khóa công khai và đăng ký giữ chỗ.
create type course_field as enum ('quality','environment','safety','energy','infosec','food','automotive');
create type course_level as enum ('foundation','practitioner','lead');
create type registration_status as enum ('new','contacted','enrolled','declined');

alter table courses
  add column slug text unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  add column field course_field,
  add column level course_level,
  add column summary text not null default '',
  add column outcomes text[] not null default '{}',
  add column audience text[] not null default '{}',
  add column prerequisites text[] not null default '{}',
  add column hours int check (hours between 1 and 1000),
  -- Null là "liên hệ báo giá".
  add column price_vnd bigint check (price_vnd >= 0),
  add column validity_months int check (validity_months between 1 and 120),
  add column listed_at timestamptz,
  add column row_version int not null default 1,
  -- Lên danh mục thì phải đủ thông tin người học cần để quyết định.
  add constraint courses_listing_complete check (listed_at is null or
    (slug is not null and field is not null and level is not null and hours is not null
     and btrim(summary) <> '' and cardinality(outcomes) >= 3));
create index courses_search_idx on courses using gin (search_text(title || ' ' || code || ' ' || summary) gin_trgm_ops);
alter table lessons add column minutes int check (minutes between 1 and 600);

create table instructor_profiles (
  user_id uuid primary key references users on delete cascade,
  headline text not null check (btrim(headline) <> ''),
  bio text not null default ''
);
create table course_instructors (
  course_id uuid not null references courses on delete cascade,
  user_id uuid not null references instructor_profiles on delete cascade,
  position int not null default 1,
  primary key (course_id, user_id)
);

create table registrations (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  course_id uuid not null references courses,
  class_id uuid references classes,
  full_name text not null check (btrim(full_name) <> ''),
  email text not null check (position('@' in email) > 1),
  phone text not null check (btrim(phone) <> ''),
  -- Có công ty là đăng ký cho doanh nghiệp.
  company text,
  seats int not null default 1 check (seats between 1 and 5000),
  note text not null default '',
  consented_at timestamptz not null default now(),
  status registration_status not null default 'new',
  staff_note text not null default '',
  handled_by uuid references users,
  enrollment_id uuid references enrollments,
  row_version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (company is not null or seats = 1),
  check ((status = 'enrolled') = (enrollment_id is not null))
);
create index registrations_queue_idx on registrations (status, created_at);

-- GĐ2: chỗ học của doanh nghiệp.
create index orders_org_idx on orders (organization_id, created_at desc);
create index invitations_seat_idx on invitations (seat_id);
-- Mỗi chỗ chỉ có một thư mời còn hiệu lực.
create unique index invitations_one_open on invitations (seat_id) where accepted_at is null and revoked_at is null;

-- Chỗ đang học hoặc đã xong thì không đổi người. Chỗ hoàn thành chỉ từ kết quả đã công bố.
create function guard_seat() returns trigger language plpgsql as $$
begin
  -- Người đã rút hoặc lớp đã hủy thì chỗ được trả lại.
  if old.state in ('learning', 'completed')
     and not exists (select 1 from enrollments e join classes c on c.id = e.class_id
                     where e.id = old.enrollment_id and (e.withdrawn_at is not null or c.cancelled_at is not null))
     and (new.assignee_email is distinct from old.assignee_email or new.enrollment_id is distinct from old.enrollment_id
          or new.state in ('unassigned', 'invited')) then
    raise exception 'Người này đã bắt đầu học' using errcode = 'LM011';
  end if;
  if new.state = 'completed' and not exists (select 1 from decisions where enrollment_id = new.enrollment_id) then
    raise exception 'Chưa công bố kết quả' using errcode = 'LM012';
  end if;
  return new;
end $$;
create trigger seats_guard before update on seats
  for each row execute function guard_seat();

create function complete_seat() returns trigger language plpgsql as $$
begin
  update seats set state = 'completed', updated_at = now() where enrollment_id = new.enrollment_id;
  return null;
end $$;
create trigger decisions_complete_seat after insert on decisions
  for each row execute function complete_seat();

-- Sửa, hủy lớp. Rút học viên giữ lịch sử.
alter table classes add column row_version int not null default 1,
  add column cancelled_at timestamptz, add column cancel_reason text,
  add constraint classes_cancel_reason check ((cancelled_at is null) = (cancel_reason is null));
alter table enrollments add column withdrawn_at timestamptz, add column withdraw_reason text,
  add column transferred_from uuid references enrollments,
  add constraint enrollments_withdraw_reason check ((withdrawn_at is null) = (withdraw_reason is null));
alter table organizations add column deactivated_at timestamptz;
create index organizations_search_idx on organizations using gin (search_text(name || ' ' || coalesce(tax_code, '')) gin_trgm_ops);

-- Chứng chỉ giữ tên lúc cấp, đổi tên tài khoản về sau không đổi chứng chỉ.
alter table certificates add column holder_name text;
update certificates t set holder_name = u.full_name from enrollments e join users u on u.id = e.user_id where e.id = t.enrollment_id;
create function set_holder_name() returns trigger language plpgsql as $$
begin
  select u.full_name into new.holder_name from enrollments e join users u on u.id = e.user_id where e.id = new.enrollment_id;
  return new;
end $$;
create trigger certificates_holder before insert on certificates for each row execute function set_holder_name();
alter table certificates alter column holder_name set not null;

-- Lớp đã hủy hoặc người đã rút thì không phát sinh kết quả mới.
create function guard_active_enrollment() returns trigger language plpgsql as $$
begin
  if exists (select 1 from enrollments e join classes c on c.id = e.class_id
             where e.id = new.enrollment_id and (e.withdrawn_at is not null or c.cancelled_at is not null)) then
    raise exception 'Lớp đã hủy hoặc học viên đã rút' using errcode = 'LM014';
  end if;
  return new;
end $$;
create trigger attempts_active before insert on attempts for each row execute function guard_active_enrollment();
create trigger scorm_active before insert or update on scorm_states for each row execute function guard_active_enrollment();
create trigger evidence_active before insert on evidence for each row execute function guard_active_enrollment();
create trigger decisions_active before insert on decisions for each row execute function guard_active_enrollment();

-- Đăng ký của công ty chuyển thành đơn đào tạo.
alter table registrations add column order_id uuid unique references orders;
create index orders_class_idx on orders (class_id);

-- ---------- Soạn bài, duyệt, xuất bản [GD3]
alter table course_versions
  add column row_version int not null default 1,
  add column based_on uuid references course_versions,
  -- Điều gì mới so với bản trước, người học và điều phối viên đọc được.
  add column changes text not null default '',
  add column created_by uuid references users,
  add column created_at timestamptz not null default now(),
  add column submitted_by uuid references users,
  add column submitted_at timestamptz,
  add constraint versions_submitted check (status <> 'in_review' or submitted_by is not null);
-- Mỗi khóa một bản đang soạn, để hai người không tách thành hai nhánh.
create unique index course_versions_one_draft on course_versions (course_id) where status in ('draft', 'in_review');
create index course_versions_review_idx on course_versions (submitted_at) where status = 'in_review';

-- lineage_id giữ nguyên khi chép sang bản mới: để so hai bản và mang ghi chú, tiến độ theo.
alter table lessons add column lineage_id uuid not null default gen_random_uuid(),
  add constraint lessons_lineage unique (version_id, lineage_id);
alter table exams add column row_version int not null default 1,
  add column lineage_id uuid not null default gen_random_uuid(),
  add constraint exams_lineage unique (version_id, lineage_id);
alter table criteria add column lineage_id uuid not null default gen_random_uuid(),
  add constraint criteria_lineage unique (version_id, lineage_id);
alter table questions add column row_version int not null default 1,
  add column created_by uuid references users,
  add column created_at timestamptz not null default now(),
  add column explanation text not null default '';
create index questions_course_idx on questions (course_id, created_at desc, id);
create index exam_questions_question_idx on exam_questions (question_id);

create trigger exams_guard before insert or update or delete on exams
  for each row execute function guard_published_content();

create function guard_exam_questions() returns trigger language plpgsql as $$
begin
  if exists (select 1 from exams x join course_versions v on v.id = x.version_id
             where v.status <> 'draft'
               and x.id in (case when tg_op = 'DELETE' then old.exam_id else new.exam_id end,
                            case when tg_op = 'INSERT' then new.exam_id else old.exam_id end)) then
    raise exception 'Đề của phiên bản này đã khóa' using errcode = 'LM002';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger exam_questions_guard before insert or update or delete on exam_questions
  for each row execute function guard_exam_questions();

-- Câu đã nằm trong đề của bản chờ duyệt, đã xuất bản, hoặc đã có người làm thì nội dung cố định. Ngừng dùng vẫn được.
create function guard_question() returns trigger language plpgsql as $$
begin
  if (new.kind, new.prompt, new.options, new.answer_key, new.explanation, new.course_id)
       is distinct from (old.kind, old.prompt, old.options, old.answer_key, old.explanation, old.course_id)
     and (exists (select 1 from exam_questions q join exams x on x.id = q.exam_id
                  join course_versions v on v.id = x.version_id
                  where q.question_id = old.id and v.status <> 'draft')
          or exists (select 1 from answers a where a.question_id = old.id)) then
    raise exception 'Câu hỏi đã dùng không sửa được' using errcode = 'LM016';
  end if;
  return new;
end $$;
create trigger questions_guard before update on questions
  for each row execute function guard_question();

-- Tệp của khóa. Nội dung nằm ở kho tệp, phục vụ từ tên miền nội dung bằng liên kết ký.
create type asset_kind as enum ('image', 'video', 'document', 'captions');
create table assets (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses,
  kind asset_kind not null,
  file_name text not null check (btrim(file_name) <> '' and length(file_name) <= 200),
  mime text not null,
  bytes bigint not null check (bytes > 0),
  sha256 bytea not null check (octet_length(sha256) = 32),
  storage_prefix text not null unique,
  uploaded_by uuid not null references users,
  created_at timestamptz not null default now(),
  -- Ẩn khỏi kho; bản cũ đang dùng vẫn mở được.
  removed_at timestamptz
);
create index assets_course_idx on assets (course_id, created_at desc, id);
create table lesson_assets (
  lesson_id uuid not null references lessons on delete cascade,
  asset_id uuid not null references assets,
  primary key (lesson_id, asset_id)
);
create index lesson_assets_asset_idx on lesson_assets (asset_id);
create function guard_lesson_asset() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from lessons l join course_versions v on v.id = l.version_id
                 join assets a on a.course_id = v.course_id where l.id = new.lesson_id and a.id = new.asset_id) then
    raise exception 'Tệp thuộc khóa khác' using errcode = 'LM017';
  end if;
  return new;
end $$;
create trigger lesson_assets_guard before insert or update on lesson_assets
  for each row execute function guard_lesson_asset();

-- Góp ý khi duyệt.
create table review_comments (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references course_versions on delete cascade,
  lesson_id uuid references lessons on delete set null,
  author_id uuid not null references users,
  body text not null check (btrim(body) <> '' and length(body) <= 2000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references users,
  check ((resolved_at is null) = (resolved_by is null))
);
create index review_comments_version_idx on review_comments (version_id, created_at, id);

-- Tiến độ bài tự soạn. Máy chủ chấm câu trắc nghiệm trong bài và tự quyết hoàn thành.
create table lesson_progress (
  enrollment_id uuid not null references enrollments on delete cascade,
  lesson_id uuid not null references lessons,
  last_block text,
  -- {mã khối: {choice: [..], correct: bool, tries: int}}
  answers jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'),
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (enrollment_id, lesson_id)
);
create trigger progress_enrollment_open before insert or update on lesson_progress
  for each row execute function guard_enrollment_open();
create trigger progress_active before insert or update on lesson_progress
  for each row execute function guard_active_enrollment();
create function guard_progress_lesson() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from enrollments e join classes c on c.id = e.class_id
                 join lessons l on l.version_id = c.version_id
                 where e.id = new.enrollment_id and l.id = new.lesson_id and l.blocks is not null) then
    raise exception 'Bài không thuộc lớp này' using errcode = 'LM018';
  end if;
  return new;
end $$;
create trigger progress_lesson before insert or update of enrollment_id, lesson_id on lesson_progress
  for each row execute function guard_progress_lesson();
