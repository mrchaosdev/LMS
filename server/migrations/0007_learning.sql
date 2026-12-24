-- ---------- Học trọn vẹn [GD5]

-- ---------- Video và ghi chú
create table video_progress (
  enrollment_id uuid not null references enrollments on delete cascade,
  lesson_id uuid not null references lessons,
  block_id text not null check (length(block_id) between 1 and 40),
  position_seconds int not null default 0 check (position_seconds >= 0),
  -- Hợp các đoạn đã xem, theo giây. Tua qua không tính.
  watched int4multirange not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (enrollment_id, lesson_id, block_id)
);
create trigger video_enrollment_open before insert or update on video_progress
  for each row execute function guard_enrollment_open();
create trigger video_active before insert or update on video_progress
  for each row execute function guard_active_enrollment();
create trigger video_lesson before insert or update of enrollment_id, lesson_id on video_progress
  for each row execute function guard_progress_lesson();
create function seconds_in(value int4multirange) returns int
language sql immutable strict parallel safe
as $$ select coalesce(sum(upper(r) - lower(r)), 0)::int from unnest(value) r $$;

-- Ghi chú riêng của học viên, không ai khác xem được. Bài lên bản mới thì tìm theo lineage_id của bài.
create table lesson_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  lesson_id uuid not null references lessons,
  block_id text check (length(block_id) between 1 and 40),
  at_seconds int check (at_seconds >= 0),
  -- Trống là chỉ đánh dấu.
  body text not null default '' check (length(body) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (at_seconds is null or block_id is not null),
  check (btrim(body) <> '' or block_id is not null)
);
create index lesson_notes_user_idx on lesson_notes (user_id, created_at desc, id);
create index lesson_notes_lesson_idx on lesson_notes (lesson_id, user_id);

-- ---------- Khóa tiên quyết và lộ trình
create table course_requirements (
  course_id uuid not null references courses on delete cascade,
  requires_id uuid not null references courses,
  primary key (course_id, requires_id),
  check (course_id <> requires_id)
);
create function guard_requirement_cycle() returns trigger language plpgsql as $$
begin
  -- Hai lần thêm ngược chiều cùng lúc phải xếp hàng, nếu không cả hai đều không thấy nhau.
  perform pg_advisory_xact_lock(hashtext('course_requirements'));
  if exists (
    with recursive need(id) as (
      select new.requires_id
      union
      select r.requires_id from course_requirements r join need n on r.course_id = n.id)
    select 1 from need where id = new.course_id) then
    raise exception 'Hai khóa không thể là điều kiện của nhau' using errcode = 'LM019';
  end if;
  return new;
end $$;
create trigger requirements_no_cycle before insert or update on course_requirements
  for each row execute function guard_requirement_cycle();
-- Cho vào học khi chưa xong khóa tiên quyết: ai cho và vì sao.
alter table enrollments add column requirement_waiver text check (btrim(requirement_waiver) <> '');

create table learning_paths (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  title text not null check (btrim(title) <> ''),
  summary text not null default '' check (length(summary) <= 2000),
  created_by uuid not null references users,
  created_at timestamptz not null default now(),
  retired_at timestamptz,
  row_version int not null default 1
);
create table path_courses (
  path_id uuid not null references learning_paths on delete cascade,
  course_id uuid not null references courses,
  position int not null check (position > 0),
  required boolean not null default true,
  primary key (path_id, course_id),
  unique (path_id, position) deferrable initially deferred
);
create table path_learners (
  path_id uuid not null references learning_paths,
  user_id uuid not null references users,
  due_on date,
  assigned_by uuid not null references users,
  assigned_at timestamptz not null default now(),
  removed_at timestamptz,
  primary key (path_id, user_id)
);
create index path_learners_user_idx on path_learners (user_id);

-- Người đã đạt khóa: có quyết định đạt, và chứng chỉ mới nhất của lần học đó không bị thu hồi.
-- Mọi chỗ cần biết "đã học khóa này chưa" đều hỏi ở đây.
create view course_passes as
  select e.user_id, v.course_id, e.id as enrollment_id, d.released_at as passed_at,
         k.id as certificate_id, k.expires_on
    from decisions d
    join enrollments e on e.id = d.enrollment_id
    join classes c on c.id = e.class_id
    join course_versions v on v.id = c.version_id
    left join lateral (select t.id, t.status, t.expires_on from certificates t where t.enrollment_id = e.id
                       order by t.issued_at desc, t.id limit 1) k on true
   where d.passed and k.status is distinct from 'withdrawn';

-- ---------- Nhắc tái chứng nhận
create table recertification_notices (
  certificate_id uuid not null references certificates on delete cascade,
  days_before int not null check (days_before in (90, 30, 7)),
  sent_at timestamptz not null default now(),
  primary key (certificate_id, days_before)
);
create index certificates_expiry_idx on certificates (expires_on) where status = 'valid' and expires_on is not null;

-- Cấp lại vì sai tên thì ghi tên đúng; không nêu thì lấy tên tài khoản như cũ.
create or replace function set_holder_name() returns trigger language plpgsql as $$
begin
  if new.holder_name is null then
    select u.full_name into new.holder_name from enrollments e join users u on u.id = e.user_id where e.id = new.enrollment_id;
  end if;
  return new;
end $$;

-- ---------- Danh sách chờ
create type waitlist_state as enum ('waiting', 'enrolled', 'removed');
create table waitlist (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes,
  email text not null check (position('@' in email) > 1),
  full_name text not null check (btrim(full_name) <> ''),
  state waitlist_state not null default 'waiting',
  registration_id uuid unique references registrations,
  added_by uuid not null references users,
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  check ((state = 'waiting') = (settled_at is null))
);
create unique index waitlist_one_place on waitlist (class_id, lower(email)) where state = 'waiting';
create index waitlist_queue_idx on waitlist (class_id, created_at, id) where state = 'waiting';

-- ---------- Bài nộp
alter type criterion_kind add value 'assignment' after 'exam';
create table assignments (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references course_versions,
  lineage_id uuid not null default gen_random_uuid(),
  row_version int not null default 1,
  title text not null check (btrim(title) <> ''),
  -- Cây chữ như khối chữ của bài học.
  instructions jsonb not null default '{"type":"doc","content":[]}',
  -- Tệp mẫu để học viên tải về.
  template_id uuid references assets,
  -- [{id, label, maxPoints, hint}]
  rubric jsonb not null default '[]' check (jsonb_typeof(rubric) = 'array'),
  pass_percent int not null default 70 check (pass_percent between 1 and 100),
  max_submissions int not null default 3 check (max_submissions between 1 and 20),
  -- Hạn tính từ ngày ghi danh. Nộp trễ vẫn nhận, có ghi là trễ.
  due_days int check (due_days between 1 and 1095),
  -- Số bạn học nhận xét chéo mỗi bài, 0 là không dùng.
  peer_reviews int not null default 0 check (peer_reviews between 0 and 5),
  unique (version_id, lineage_id)
);
create trigger assignments_guard before insert or update or delete on assignments
  for each row execute function guard_published_content();
create function guard_assignment_template() returns trigger language plpgsql as $$
begin
  if new.template_id is not null and not exists (
    select 1 from course_versions v join assets a on a.course_id = v.course_id
    where v.id = new.version_id and a.id = new.template_id) then
    raise exception 'Tệp thuộc khóa khác' using errcode = 'LM017';
  end if;
  return new;
end $$;
create trigger assignments_template before insert or update on assignments
  for each row execute function guard_assignment_template();

create type submission_state as enum ('draft', 'submitted', 'graded', 'returned');
create table submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references assignments,
  enrollment_id uuid not null references enrollments,
  number int not null check (number > 0),
  state submission_state not null default 'draft',
  body text not null default '' check (length(body) <= 50000),
  row_version int not null default 1,
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  late boolean not null default false,
  -- {mã tiêu chí: điểm}. Nháp của người chấm nằm ở submission_marks, học viên không thấy.
  scores jsonb,
  points int check (points >= 0),
  max_points int not null check (max_points > 0),
  passed boolean,
  feedback text not null default '' check (length(feedback) <= 10000),
  graded_by uuid references users,
  graded_at timestamptz,
  unique (assignment_id, enrollment_id, number),
  check ((state = 'draft') = (submitted_at is null)),
  check ((state in ('graded', 'returned')) = (graded_at is not null)),
  check ((state = 'graded') = (points is not null)),
  check ((points is null) = (passed is null)),
  check (points <= max_points)
);
-- Mỗi người mỗi bài chỉ một lần đang dở hoặc đang chờ chấm.
create unique index submissions_one_open on submissions (assignment_id, enrollment_id) where state in ('draft', 'submitted');
create index submissions_queue_idx on submissions (submitted_at, id) where state = 'submitted';
create index submissions_enrollment_idx on submissions (enrollment_id);
create trigger submissions_enrollment_open before insert on submissions
  for each row execute function guard_enrollment_open();
create trigger submissions_active before insert on submissions
  for each row execute function guard_active_enrollment();
create function guard_submission() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if not exists (select 1 from enrollments e join classes c on c.id = e.class_id
                   join assignments a on a.version_id = c.version_id
                   where e.id = new.enrollment_id and a.id = new.assignment_id) then
      raise exception 'Bài nộp không thuộc lớp này' using errcode = 'LM020';
    end if;
    return new;
  end if;
  if old.state <> 'draft' and (new.body, new.submitted_at, new.assignment_id)
       is distinct from (old.body, old.submitted_at, old.assignment_id) then
    raise exception 'Bài đã nộp' using errcode = 'LM003';
  end if;
  if new.graded_by is not null and new.graded_by = (select user_id from enrollments where id = new.enrollment_id) then
    raise exception 'Không ai chấm bài của chính mình' using errcode = 'LM021';
  end if;
  return new;
end $$;
create trigger submissions_guard before insert or update on submissions
  for each row execute function guard_submission();

create table submission_files (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references submissions on delete cascade,
  file_name text not null check (btrim(file_name) <> '' and length(file_name) <= 200),
  mime text not null,
  bytes bigint not null check (bytes > 0),
  storage_prefix text not null unique,
  created_at timestamptz not null default now()
);
create index submission_files_idx on submission_files (submission_id, created_at, id);
create function guard_submission_file() returns trigger language plpgsql as $$
begin
  if exists (select 1 from submissions s
             where s.id = case when tg_op = 'DELETE' then old.submission_id else new.submission_id end and s.state <> 'draft') then
    raise exception 'Bài đã nộp' using errcode = 'LM003';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger submission_files_guard before insert or update or delete on submission_files
  for each row execute function guard_submission_file();

-- Điểm nháp của giảng viên và nhận xét của bạn học. Điểm chính thức nằm ở submissions.
create type mark_kind as enum ('instructor', 'peer');
create table submission_marks (
  submission_id uuid not null references submissions on delete cascade,
  marker_id uuid not null references users,
  kind mark_kind not null,
  scores jsonb not null default '{}' check (jsonb_typeof(scores) = 'object'),
  comment text not null default '' check (length(comment) <= 10000),
  assigned_at timestamptz not null default now(),
  -- Với bạn học: đã gửi nhận xét. Với giảng viên luôn trống, vì chấm xong thì ghi vào submissions.
  done_at timestamptz,
  primary key (submission_id, marker_id)
);
create index submission_marks_peer_idx on submission_marks (marker_id, assigned_at) where kind = 'peer';
create function guard_mark() returns trigger language plpgsql as $$
begin
  if exists (select 1 from submissions s join enrollments e on e.id = s.enrollment_id
             where s.id = new.submission_id and e.user_id = new.marker_id) then
    raise exception 'Không ai chấm bài của chính mình' using errcode = 'LM021';
  end if;
  return new;
end $$;
create trigger submission_marks_guard before insert or update on submission_marks
  for each row execute function guard_mark();

-- ---------- Yêu cầu của học viên: phúc khảo, khiếu nại điều kiện, gia hạn, học bù, sửa tên chứng chỉ
create type request_kind as enum ('exam', 'assignment', 'criterion', 'extension', 'makeup', 'certificate_name');
create type request_state as enum ('open', 'accepted', 'rejected', 'cancelled');
create table learner_requests (
  id uuid primary key default gen_random_uuid(),
  kind request_kind not null,
  enrollment_id uuid not null references enrollments,
  attempt_id uuid references attempts,
  submission_id uuid references submissions,
  criterion_id uuid references criteria,
  session_id uuid references class_sessions,
  reason text not null check (length(btrim(reason)) between 10 and 2000),
  -- Tên đúng, chỉ cho certificate_name.
  wanted text check (length(wanted) <= 200),
  state request_state not null default 'open',
  due_at timestamptz not null default now() + interval '5 days',
  response text not null default '' check (length(response) <= 2000),
  handled_by uuid references users,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'exam') = (attempt_id is not null)),
  check ((kind = 'assignment') = (submission_id is not null)),
  check ((kind = 'criterion') = (criterion_id is not null)),
  check ((kind = 'makeup') = (session_id is not null)),
  check ((kind = 'certificate_name') = (wanted is not null)),
  check ((state in ('accepted', 'rejected')) = (handled_by is not null)),
  check ((state = 'open') = (handled_at is null)),
  check (state <> 'rejected' or btrim(response) <> '')
);
-- Một việc chỉ một yêu cầu đang mở.
create unique index requests_one_open on learner_requests
  (kind, enrollment_id, coalesce(attempt_id, submission_id, criterion_id, session_id, enrollment_id)) where state = 'open';
create index requests_queue_idx on learner_requests (due_at, id) where state = 'open';
create index requests_enrollment_idx on learner_requests (enrollment_id, created_at desc);
create function guard_request() returns trigger language plpgsql as $$
declare owner uuid := (select user_id from enrollments where id = new.enrollment_id);
begin
  if tg_op = 'UPDATE' and old.state <> 'open' then
    raise exception 'Yêu cầu đã xử lý' using errcode = 'LM022';
  end if;
  if exists (select 1 from attempts where id = new.attempt_id and enrollment_id <> new.enrollment_id)
     or exists (select 1 from submissions where id = new.submission_id and enrollment_id <> new.enrollment_id) then
    raise exception 'Bài không thuộc lớp này' using errcode = 'LM020';
  end if;
  if new.handled_by is not null and (
       new.handled_by = owner
       or exists (select 1 from attempts where id = new.attempt_id and graded_by = new.handled_by)
       or exists (select 1 from submissions where id = new.submission_id and graded_by = new.handled_by)
       or exists (select 1 from evidence_current where enrollment_id = new.enrollment_id
                  and criterion_id = new.criterion_id and recorded_by = new.handled_by)) then
    raise exception 'Người chấm không tự xử lý phúc khảo' using errcode = 'LM021';
  end if;
  return new;
end $$;
create trigger requests_guard before insert or update on learner_requests
  for each row execute function guard_request();

-- Mỗi lần đổi điểm đã chốt: cũ, mới, ai, theo yêu cầu nào.
create table grade_changes (
  id bigint generated always as identity primary key,
  request_id uuid not null references learner_requests,
  attempt_id uuid references attempts,
  submission_id uuid references submissions,
  old_points int not null,
  new_points int not null,
  old_passed boolean not null,
  new_passed boolean not null,
  changed_by uuid not null references users,
  changed_at timestamptz not null default now(),
  check (num_nonnulls(attempt_id, submission_id) = 1)
);
create trigger grade_changes_append_only before update or delete on grade_changes
  for each row execute function reject_change();
create function guard_final_grade() returns trigger language plpgsql as $$
declare request uuid := nullif(current_setting('lms.request_id', true), '')::uuid;
declare points_changed boolean;
begin
  if tg_table_name = 'attempts' then
    points_changed := old.status = 'graded' and (new.score, new.status) is distinct from (old.score, old.status);
  else
    points_changed := old.state = 'graded' and (new.points, new.passed, new.state) is distinct from (old.points, old.passed, old.state);
  end if;
  if points_changed and not exists (
    select 1 from grade_changes g join learner_requests r on r.id = g.request_id and r.state = 'accepted'
    where g.request_id = request and new.id in (g.attempt_id, g.submission_id)) then
    raise exception 'Điểm đã chốt chỉ đổi qua phúc khảo' using errcode = 'LM023';
  end if;
  return new;
end $$;
create trigger attempts_final before update on attempts for each row execute function guard_final_grade();
create trigger submissions_final before update on submissions for each row execute function guard_final_grade();

-- Kết quả đã công bố chỉ đổi từ chưa đạt thành đạt, và phải theo một yêu cầu đã chấp nhận.
alter table decisions add column request_id uuid references learner_requests;
create table decision_history (
  id bigint generated always as identity primary key,
  enrollment_id uuid not null references enrollments,
  passed boolean not null,
  released_by uuid not null references users,
  released_at timestamptz not null,
  replaced_at timestamptz not null default now()
);
create trigger decision_history_append_only before update or delete on decision_history
  for each row execute function reject_change();
drop trigger decisions_append_only on decisions;
create function guard_decision_change() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' or old.passed or not new.passed or new.enrollment_id <> old.enrollment_id
     or new.request_id is not distinct from old.request_id
     or not exists (select 1 from learner_requests r where r.id = new.request_id
                    and r.enrollment_id = new.enrollment_id and r.state = 'accepted') then
    raise exception 'Kết quả đã công bố chỉ đổi qua phúc khảo' using errcode = 'LM001';
  end if;
  insert into decision_history (enrollment_id, passed, released_by, released_at)
    values (old.enrollment_id, old.passed, old.released_by, old.released_at);
  return new;
end $$;
create trigger decisions_change before update or delete on decisions
  for each row execute function guard_decision_change();
drop trigger decisions_guard on decisions;
create trigger decisions_guard before insert or update on decisions
  for each row execute function guard_decision();
-- Sau công bố, bằng chứng chỉ thêm được trong lúc xử lý một yêu cầu đã chấp nhận của đúng người đó.
create or replace function guard_evidence() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from enrollments e join classes cl on cl.id = e.class_id
                 join criteria c on c.version_id = cl.version_id
                 where e.id = new.enrollment_id and c.id = new.criterion_id) then
    raise exception 'Điều kiện không thuộc khóa học này' using errcode = 'LM009';
  end if;
  if exists (select 1 from decisions where enrollment_id = new.enrollment_id)
     and not exists (select 1 from learner_requests r
                     where r.id = nullif(current_setting('lms.request_id', true), '')::uuid
                       and r.enrollment_id = new.enrollment_id and r.state = 'accepted') then
    raise exception 'Kết quả đã công bố' using errcode = 'LM010';
  end if;
  return new;
end $$;

-- ---------- Thi: thêm giờ, đề rút ngẫu nhiên
create table accommodations (
  enrollment_id uuid primary key references enrollments on delete cascade,
  extra_percent int not null check (extra_percent between 1 and 100),
  reason text not null check (length(btrim(reason)) between 10 and 2000),
  approved_by uuid not null references users,
  approved_at timestamptz not null default now()
);
create function guard_accommodation() returns trigger language plpgsql as $$
begin
  if exists (select 1 from enrollments where id = new.enrollment_id and user_id = new.approved_by) then
    raise exception 'Không tự duyệt cho chính mình' using errcode = 'LM021';
  end if;
  return new;
end $$;
create trigger accommodations_guard before insert or update on accommodations
  for each row execute function guard_accommodation();
-- Rút câu ngẫu nhiên từ ngân hàng, cộng thêm vào các câu cố định của đề.
create table exam_draws (
  exam_id uuid not null references exams on delete cascade,
  position int not null check (position > 0),
  topic text not null check (btrim(topic) <> ''),
  difficulty int check (difficulty between 1 and 5),
  count int not null check (count between 1 and 200),
  points int not null check (points between 1 and 100),
  primary key (exam_id, position)
);
create trigger exam_draws_guard before insert or update or delete on exam_draws
  for each row execute function guard_exam_questions();

-- ---------- Khảo sát ẩn danh: biết ai đã trả lời, không biết ai trả lời gì
create table survey_receipts (
  enrollment_id uuid primary key references enrollments on delete cascade,
  -- Chỉ ghi ngày, để không ghép giờ trả lời với nội dung.
  answered_on date,
  reminders int not null default 0 check (reminders between 0 and 2),
  reminded_at timestamptz
);
create table survey_answers (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes,
  content int not null check (content between 1 and 5),
  instructor int not null check (instructor between 1 and 5),
  organisation int not null check (organisation between 1 and 5),
  usefulness int not null check (usefulness between 1 and 5),
  recommend int not null check (recommend between 0 and 10),
  comment text not null default '' check (length(comment) <= 2000)
);
create index survey_answers_class_idx on survey_answers (class_id);

-- ---------- Tùy chọn hiển thị theo tài khoản
create table user_preferences (
  user_id uuid primary key references users on delete cascade,
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  text_size text not null default 'normal' check (text_size in ('normal', 'large', 'larger')),
  easy_font boolean not null default false,
  welcomed_at timestamptz
);
