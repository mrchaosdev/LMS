-- ---------- Điểm thưởng và cộng đồng [GD6]
alter type role_kind add value 'moderator';

-- ---------- Bù GĐ5: học thử, chấm lại câu bỏ trống khi phúc khảo
alter table lessons add column trial boolean not null default false;
create or replace function guard_answer() returns trigger language plpgsql as $$
declare a attempts;
begin
  if tg_op = 'UPDATE' and new.value = old.value and new.revision = old.revision then
    return new;
  end if;
  select * into a from attempts where id = new.attempt_id for share;
  -- Câu bỏ trống chỉ có dòng để ghi điểm khi phúc khảo được chấp nhận, và vẫn là câu trống.
  if tg_op = 'INSERT' and a.status = 'graded' and new.value = '[]'::jsonb and exists (
       select 1 from learner_requests r where r.id = nullif(current_setting('lms.request_id', true), '')::uuid
         and r.attempt_id = new.attempt_id and r.state = 'accepted') then
    return new;
  end if;
  if a.status <> 'in_progress' then
    raise exception 'Bài đã nộp' using errcode = 'LM003';
  end if;
  if clock_timestamp() > a.deadline_at + interval '5 seconds' then
    raise exception 'Đã hết giờ' using errcode = 'LM004';
  end if;
  return new;
end $$;

-- ---------- Trang cá nhân và cách hiện tên
create type board_name as enum ('auto', 'name', 'nickname', 'hidden');
create table profiles (
  user_id uuid primary key references users on delete cascade,
  -- Dùng trong đường dẫn trang cá nhân; ngẫu nhiên nên không đoán ra người.
  handle text not null unique default 'hv-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  nickname text check (length(btrim(nickname)) between 2 and 40),
  bio text not null default '' check (length(bio) <= 500),
  -- auto: tên thật trong lớp và doanh nghiệp, biệt danh ở bảng toàn hệ thống. hidden: không có mặt ở bảng nào.
  board board_name not null default 'auto',
  -- Trang riêng tư tới khi tự mở; mở rồi vẫn chọn từng mục.
  is_public boolean not null default false,
  show_badges boolean not null default false,
  show_certificates boolean not null default false,
  show_courses boolean not null default false,
  streak_on boolean not null default true,
  celebrate boolean not null default true,
  -- Số ngày muốn học mỗi tuần.
  weekly_goal int check (weekly_goal between 1 and 7),
  muted_until timestamptz,
  updated_at timestamptz not null default now()
);
create unique index profiles_nickname_key on profiles (search_text(nickname)) where nickname is not null;
insert into profiles (user_id) select id from users;
create function make_profile() returns trigger language plpgsql as $$
begin
  insert into profiles (user_id) values (new.id) on conflict do nothing;
  return null;
end $$;
create trigger users_profile after insert on users for each row execute function make_profile();

-- ---------- Sổ điểm
create table point_rules (
  code text primary key,
  points int not null check (points between 0 and 1000),
  -- Tổng điểm tối đa của luật này mỗi ngày cho một người, trống là không giới hạn.
  daily_cap int check (daily_cap between 1 and 10000),
  enabled boolean not null default true,
  row_version int not null default 1,
  updated_by uuid references users,
  updated_at timestamptz not null default now()
);
insert into point_rules (code, points, daily_cap) values
  ('lesson_done', 10, 100),
  -- Trạng thái gói SCORM do trình duyệt báo nên chỉ cộng ít.
  ('scorm_done', 5, 30),
  ('exam_passed', 50, null),
  ('assignment_passed', 40, null),
  ('course_passed', 100, null),
  ('answer_accepted', 15, 60),
  ('peer_review_sent', 10, 40);
create table point_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null references users,
  rule text not null references point_rules,
  -- Việc sinh ra điểm, ví dụ `lesson:<ghi danh>:<bài>`.
  source text not null check (length(source) between 1 and 200),
  points int not null,
  class_id uuid references classes,
  course_id uuid references courses,
  reverses bigint unique references point_entries,
  reason text check (length(reason) <= 500),
  recorded_by uuid references users,
  at timestamptz not null default now(),
  check (case when reverses is null then points >= 0 else points <= 0 end)
);
create unique index point_entries_once on point_entries (user_id, rule, source) where reverses is null;
create index point_entries_user_idx on point_entries (user_id, at desc);
create index point_entries_class_idx on point_entries (class_id, at) where class_id is not null;
create index point_entries_at_idx on point_entries (at);
create trigger point_entries_append_only before update or delete on point_entries
  for each row execute function reject_change();

create table point_levels (
  level int primary key check (level between 1 and 50),
  min_points int not null unique check (min_points >= 0)
);
insert into point_levels (level, min_points) values
  (1, 0), (2, 100), (3, 250), (4, 500), (5, 900), (6, 1400), (7, 2000), (8, 3000), (9, 4500), (10, 6500);
create table point_totals (
  user_id uuid primary key references users on delete cascade,
  total int not null default 0,
  -- Cấp cao nhất từng đạt. Không giảm khi bị trừ điểm hay khi đổi mốc.
  level int not null default 1
);
create function add_to_total() returns trigger language plpgsql as $$
declare original point_entries;
begin
  if new.reverses is not null then
    select * into original from point_entries where id = new.reverses;
    if original.reverses is not null or (original.user_id, original.rule, original.source, -original.points)
         is distinct from (new.user_id, new.rule, new.source, new.points) then
      raise exception 'Dòng thu hồi không khớp dòng gốc' using errcode = 'LM024';
    end if;
  end if;
  insert into point_totals as t (user_id, total) values (new.user_id, new.points)
    on conflict (user_id) do update set total = t.total + excluded.total;
  update point_totals t set level = greatest(t.level,
    (select coalesce(max(l.level), 1) from point_levels l where l.min_points <= t.total)) where t.user_id = new.user_id;
  return null;
end $$;
create trigger point_entries_total after insert on point_entries for each row execute function add_to_total();

-- Cách duy nhất để cộng điểm. Trả số điểm vừa cộng, 0 khi đã cộng rồi, luật tắt hoặc hết trần ngày.
create function award_points(who uuid, what text, src text, klass uuid default null, course uuid default null) returns int
language plpgsql as $$
declare r point_rules; given int; earned int;
begin
  select * into r from point_rules where code = what;
  if r.code is null then
    raise exception 'Không có luật điểm %', what;
  end if;
  if not r.enabled then
    return 0;
  end if;
  insert into point_totals (user_id) values (who) on conflict do nothing;
  -- Hai việc của cùng một người xếp hàng ở đây, nên không vượt trần ngày.
  perform 1 from point_totals where user_id = who for update;
  if exists (select 1 from point_entries e where e.user_id = who and e.rule = what and e.source = src and e.reverses is null) then
    return 0;
  end if;
  select coalesce(sum(e.points), 0) into earned from point_entries e
   where e.user_id = who and e.rule = what and e.reverses is null
     and e.at >= (date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh');
  given := case when r.daily_cap is null then r.points else least(r.points, greatest(r.daily_cap - earned, 0)) end;
  insert into point_entries (user_id, rule, source, points, class_id, course_id) values (who, what, src, given, klass, course);
  return given;
end $$;
-- Thu hồi điểm của một việc. Chưa cộng hoặc đã thu hồi thì không làm gì.
create function reverse_points(who uuid, what text, src text, why text, actor uuid default null) returns int
language plpgsql as $$
declare e point_entries;
begin
  perform 1 from point_totals where user_id = who for update;
  select * into e from point_entries p where p.user_id = who and p.rule = what and p.source = src and p.reverses is null
    and not exists (select 1 from point_entries x where x.reverses = p.id);
  if e.id is null then
    return 0;
  end if;
  insert into point_entries (user_id, rule, source, points, class_id, course_id, reverses, reason, recorded_by)
    values (who, what, src, -e.points, e.class_id, e.course_id, e.id, why, actor);
  return -e.points;
end $$;

-- Ngày có học theo giờ Việt Nam. Chuỗi ngày tính từ bảng này.
create table study_days (
  user_id uuid not null references users on delete cascade,
  day date not null,
  primary key (user_id, day)
);

-- ---------- Huy hiệu
create type badge_metric as enum
  ('lessons_done', 'courses_passed', 'course_passed', 'exams_passed', 'streak_days', 'answers_accepted', 'peer_reviews', 'manual');
create table badges (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9-]{1,39}$'),
  name text not null check (btrim(name) <> ''),
  description text not null default '' check (length(description) <= 500),
  icon text not null check (icon in ('star', 'book', 'shield', 'flame', 'medal', 'chat', 'check', 'helmet')),
  metric badge_metric not null,
  threshold int not null default 1 check (threshold between 1 and 10000),
  course_id uuid references courses,
  created_by uuid references users,
  retired_at timestamptz,
  row_version int not null default 1,
  created_at timestamptz not null default now(),
  check ((metric = 'course_passed') = (course_id is not null))
);
insert into badges (code, name, description, icon, metric, threshold) values
  ('BAI-DAU', 'Bài đầu tiên', 'Hoàn thành bài học đầu tiên.', 'book', 'lessons_done', 1),
  ('BAI-25', 'Hai mươi lăm bài', 'Hoàn thành 25 bài học.', 'book', 'lessons_done', 25),
  ('KHOA-DAU', 'Khóa đầu tiên', 'Đạt một khóa học.', 'medal', 'courses_passed', 1),
  ('KHOA-5', 'Năm khóa', 'Đạt năm khóa học khác nhau.', 'medal', 'courses_passed', 5),
  ('CHUOI-7', 'Bảy ngày liền', 'Học bảy ngày liền.', 'flame', 'streak_days', 7),
  ('CHUOI-30', 'Ba mươi ngày liền', 'Học ba mươi ngày liền.', 'flame', 'streak_days', 30),
  ('GIUP-BAN', 'Người giúp bạn', 'Mười câu trả lời được chọn là đúng.', 'chat', 'answers_accepted', 10),
  ('NHAN-XET', 'Người đọc kỹ', 'Gửi mười nhận xét bài của bạn học.', 'check', 'peer_reviews', 10);
create table user_badges (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  badge_id uuid not null references badges,
  -- Câu người dùng đọc được: vì sao có huy hiệu này.
  reason text not null check (btrim(reason) <> ''),
  -- Trống là máy tự cấp.
  granted_by uuid references users,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references users,
  revoke_reason text,
  check ((revoked_at is null) = (revoke_reason is null)),
  check (granted_by is distinct from user_id)
);
create unique index user_badges_once on user_badges (user_id, badge_id) where revoked_at is null;

-- ---------- Thử thách
create table challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null check (btrim(title) <> ''),
  description text not null default '' check (length(description) <= 2000),
  -- Cả hai trống là toàn hệ thống.
  class_id uuid references classes,
  organization_id uuid references organizations,
  team boolean not null default false,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  -- Trao cho mọi người đạt mốc điểm này; trống thì trao cho hạng nhất.
  target_points int check (target_points > 0),
  badge_id uuid references badges,
  created_by uuid not null references users,
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancel_reason text,
  -- Đã chốt kết quả và trao huy hiệu.
  settled_at timestamptz,
  row_version int not null default 1,
  check (ends_at > starts_at),
  check (num_nonnulls(class_id, organization_id) <= 1),
  check ((cancelled_at is null) = (cancel_reason is null)),
  check (cancelled_at is null or settled_at is null)
);
create table challenge_teams (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references challenges on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  unique (challenge_id, name),
  unique (id, challenge_id)
);
create table challenge_members (
  challenge_id uuid not null references challenges on delete cascade,
  user_id uuid not null references users,
  team_id uuid,
  -- Người vào muộn chỉ tính điểm từ lúc vào.
  joined_at timestamptz not null default now(),
  primary key (challenge_id, user_id),
  foreign key (team_id, challenge_id) references challenge_teams (id, challenge_id)
);
create table challenge_results (
  challenge_id uuid not null references challenges on delete cascade,
  user_id uuid not null references users,
  team_id uuid,
  points int not null,
  rank int not null,
  primary key (challenge_id, user_id)
);
create function guard_challenge_member() returns trigger language plpgsql as $$
begin
  if exists (select 1 from challenges c where c.id = new.challenge_id
             and (c.cancelled_at is not null or c.ends_at <= now() or c.team <> (new.team_id is not null))) then
    raise exception 'Thử thách đã đóng hoặc sai kiểu đội' using errcode = 'LM025';
  end if;
  return new;
end $$;
create trigger challenge_members_guard before insert or update on challenge_members
  for each row execute function guard_challenge_member();

-- ---------- Hỏi đáp, bảng tin lớp, bài viết
create type thread_kind as enum ('question', 'class_post', 'article');
create type content_state as enum ('visible', 'pending', 'rejected', 'hidden', 'deleted');
create table threads (
  id uuid primary key default gen_random_uuid(),
  kind thread_kind not null,
  class_id uuid references classes,
  lesson_id uuid references lessons,
  block_id text check (length(block_id) between 1 and 40),
  at_seconds int check (at_seconds >= 0),
  author_id uuid not null references users,
  title text not null check (length(btrim(title)) between 3 and 200),
  -- Markdown rút gọn, lọc khi xuất ra.
  body text not null check (length(body) <= 20000),
  state content_state not null default 'visible',
  -- Lời từ chối bài viết.
  review_note text,
  reviewed_by uuid references users,
  accepted_reply_id uuid,
  pinned_at timestamptz,
  row_version int not null default 1,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  published_at timestamptz,
  last_at timestamptz not null default now(),
  check ((kind = 'article') = (class_id is null)),
  check (kind = 'question' or (lesson_id is null and accepted_reply_id is null)),
  check (lesson_id is not null or block_id is null),
  check (block_id is not null or at_seconds is null),
  check (kind = 'article' or state not in ('pending', 'rejected'))
);
create index threads_class_idx on threads (class_id, kind, last_at desc) where class_id is not null;
create index threads_lesson_idx on threads (lesson_id) where lesson_id is not null;
create index threads_author_idx on threads (author_id, created_at desc);
create index threads_article_idx on threads (state, published_at desc) where kind = 'article';
create index threads_search_idx on threads using gin (search_text(title || ' ' || body) gin_trgm_ops);
create table replies (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references threads,
  -- Một tầng trả lời.
  parent_id uuid,
  author_id uuid not null references users,
  body text not null check (length(btrim(body)) between 1 and 10000),
  state content_state not null default 'visible' check (state not in ('pending', 'rejected')),
  row_version int not null default 1,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  unique (id, thread_id),
  foreign key (parent_id, thread_id) references replies (id, thread_id)
);
create index replies_thread_idx on replies (thread_id, created_at, id);
create index replies_author_idx on replies (author_id, created_at desc);
alter table threads add foreign key (accepted_reply_id, id) references replies (id, thread_id);
create type reaction_kind as enum ('like', 'thanks', 'useful');
create table reactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references users on delete cascade,
  thread_id uuid references threads,
  reply_id uuid references replies,
  kind reaction_kind not null,
  at timestamptz not null default now(),
  unique nulls not distinct (user_id, thread_id, reply_id),
  check (num_nonnulls(thread_id, reply_id) = 1)
);
create index reactions_thread_idx on reactions (thread_id) where thread_id is not null;
create index reactions_reply_idx on reactions (reply_id) where reply_id is not null;
create table mentions (
  thread_id uuid not null references threads,
  reply_id uuid references replies,
  user_id uuid not null references users on delete cascade,
  unique nulls not distinct (thread_id, reply_id, user_id)
);
create table follows (
  follower_id uuid not null references users on delete cascade,
  author_id uuid not null references users on delete cascade,
  at timestamptz not null default now(),
  primary key (follower_id, author_id),
  check (follower_id <> author_id)
);

-- ---------- Đánh giá khóa
create table course_reviews (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses,
  enrollment_id uuid not null references enrollments,
  author_id uuid not null references users,
  stars int not null check (stars between 1 and 5),
  body text not null default '' check (length(body) <= 5000),
  state content_state not null default 'visible' check (state not in ('pending', 'rejected')),
  answer text check (length(btrim(answer)) between 1 and 5000),
  answered_by uuid references users,
  answered_at timestamptz,
  row_version int not null default 1,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  unique (course_id, author_id),
  check ((answer is null) = (answered_by is null)),
  check ((answer is null) = (answered_at is null)),
  check (answered_by is distinct from author_id)
);

-- Bản cũ của nội dung đã sửa, chỉ người kiểm duyệt đọc.
create table content_revisions (
  id bigint generated always as identity primary key,
  thread_id uuid references threads,
  reply_id uuid references replies,
  review_id uuid references course_reviews,
  title text,
  body text not null,
  replaced_at timestamptz not null default now(),
  check (num_nonnulls(thread_id, reply_id, review_id) = 1)
);
create trigger content_revisions_append_only before update or delete on content_revisions
  for each row execute function reject_change();
create function keep_revision() returns trigger language plpgsql as $$
begin
  if tg_table_name = 'threads' then
    if (new.title, new.body) is distinct from (old.title, old.body) then
      insert into content_revisions (thread_id, title, body) values (old.id, old.title, old.body);
    end if;
  elsif new.body is distinct from old.body then
    if tg_table_name = 'replies' then
      insert into content_revisions (reply_id, body) values (old.id, old.body);
    else
      insert into content_revisions (review_id, body) values (old.id, old.body);
    end if;
  end if;
  return null;
end $$;
create trigger threads_revision after update on threads for each row execute function keep_revision();
create trigger replies_revision after update on replies for each row execute function keep_revision();
create trigger reviews_revision after update on course_reviews for each row execute function keep_revision();

-- Người đang bị khóa quyền đăng không thêm và không sửa chữ của mình được, kể cả khi gọi thẳng API.
create function guard_muted() returns trigger language plpgsql as $$
begin
  if (tg_op = 'INSERT' or new.body is distinct from old.body)
     and exists (select 1 from profiles where user_id = new.author_id and muted_until > now()) then
    raise exception 'Đang bị khóa quyền đăng' using errcode = 'LM026';
  end if;
  return new;
end $$;
create trigger threads_muted before insert or update on threads for each row execute function guard_muted();
create trigger replies_muted before insert or update on replies for each row execute function guard_muted();
create trigger reviews_muted before insert or update on course_reviews for each row execute function guard_muted();
create function guard_content_place() returns trigger language plpgsql as $$
begin
  if tg_table_name = 'threads' then
    if new.lesson_id is not null and not exists (
         select 1 from classes c join lessons l on l.version_id = c.version_id where c.id = new.class_id and l.id = new.lesson_id) then
      raise exception 'Bài không thuộc lớp này' using errcode = 'LM027';
    end if;
  elsif tg_table_name = 'replies' then
    if exists (select 1 from replies p where p.id = new.parent_id and p.parent_id is not null) then
      raise exception 'Chỉ trả lời một tầng' using errcode = 'LM027';
    end if;
  elsif not exists (select 1 from enrollments e join classes c on c.id = e.class_id join course_versions v on v.id = c.version_id
                    where e.id = new.enrollment_id and e.user_id = new.author_id and v.course_id = new.course_id) then
    raise exception 'Chỉ người đã học mới đánh giá được' using errcode = 'LM027';
  end if;
  return new;
end $$;
create trigger threads_place before insert or update of class_id, lesson_id on threads
  for each row execute function guard_content_place();
create trigger replies_place before insert or update of parent_id on replies
  for each row execute function guard_content_place();
create trigger reviews_place before insert or update of enrollment_id, author_id, course_id on course_reviews
  for each row execute function guard_content_place();

-- ---------- Bộ sưu tập
create table collections (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 120),
  description text not null default '' check (length(description) <= 1000),
  -- Nơi nút Lưu khóa bỏ vào. Mỗi người một.
  is_default boolean not null default false,
  -- Có mã là đang chia sẻ. Tắt rồi bật lại ra mã khác.
  share_code text unique check (length(share_code) = 32),
  row_version int not null default 1,
  created_at timestamptz not null default now()
);
create unique index collections_default_key on collections (owner_id) where is_default;
create table collection_items (
  collection_id uuid not null references collections on delete cascade,
  course_id uuid not null references courses,
  position int not null check (position > 0),
  note text not null default '' check (length(note) <= 500),
  primary key (collection_id, course_id),
  unique (collection_id, position) deferrable initially deferred
);

-- ---------- Bình chọn trong buổi học
create type poll_state as enum ('draft', 'open', 'closed');
create table polls (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references classes,
  question text not null check (length(btrim(question)) between 1 and 500),
  -- [{id, text}], từ 2 tới 10 lựa chọn.
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 10),
  multiple boolean not null default false,
  state poll_state not null default 'draft',
  created_by uuid not null references users,
  created_at timestamptz not null default now(),
  opened_at timestamptz,
  closed_at timestamptz
);
create index polls_class_idx on polls (class_id, created_at desc);
-- Bấm hai lần hay gửi lại khi mất mạng chỉ đổi lựa chọn, không thêm phiếu.
create table poll_votes (
  poll_id uuid not null references polls on delete cascade,
  user_id uuid not null references users on delete cascade,
  choice jsonb not null check (jsonb_typeof(choice) = 'array' and jsonb_array_length(choice) between 1 and 10),
  primary key (poll_id, user_id)
);
create function guard_poll_vote() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from polls p where p.id = new.poll_id and p.state = 'open') then
    raise exception 'Bình chọn đã đóng' using errcode = 'LM025';
  end if;
  return new;
end $$;
create trigger poll_votes_guard before insert or update on poll_votes for each row execute function guard_poll_vote();

-- ---------- Báo cáo và kiểm duyệt
create type report_reason as enum ('spam', 'abuse', 'exam_leak', 'privacy', 'wrong', 'other');
create type report_state as enum ('open', 'upheld', 'dismissed');
create table content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references users,
  thread_id uuid references threads,
  reply_id uuid references replies,
  review_id uuid references course_reviews,
  reason report_reason not null,
  note text not null default '' check (length(note) <= 1000),
  state report_state not null default 'open',
  handled_by uuid references users,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  unique nulls not distinct (reporter_id, thread_id, reply_id, review_id),
  check (num_nonnulls(thread_id, reply_id, review_id) = 1),
  check ((state = 'open') = (handled_at is null)),
  check ((state = 'open') = (handled_by is null))
);
create index content_reports_open_idx on content_reports (created_at) where state = 'open';
create type moderation_kind as enum ('hide', 'restore', 'mute', 'unmute');
create table moderation_actions (
  id uuid primary key default gen_random_uuid(),
  kind moderation_kind not null,
  -- Người bị xử lý, là tác giả của nội dung.
  user_id uuid not null references users,
  thread_id uuid references threads,
  reply_id uuid references replies,
  review_id uuid references course_reviews,
  reason text not null check (length(btrim(reason)) between 5 and 2000),
  muted_until timestamptz,
  actor_id uuid not null references users,
  at timestamptz not null default now(),
  check (num_nonnulls(thread_id, reply_id, review_id) = case when kind in ('hide', 'restore') then 1 else 0 end),
  check ((kind = 'mute') = (muted_until is not null)),
  check (actor_id <> user_id)
);
create index moderation_actions_user_idx on moderation_actions (user_id, at desc);
create trigger moderation_actions_append_only before update or delete on moderation_actions
  for each row execute function reject_change();
create table moderation_appeals (
  id uuid primary key default gen_random_uuid(),
  action_id uuid not null unique references moderation_actions,
  body text not null check (length(btrim(body)) between 10 and 2000),
  state request_state not null default 'open' check (state <> 'cancelled'),
  response text not null default '' check (length(response) <= 2000),
  handled_by uuid references users,
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  check ((state = 'open') = (handled_at is null)),
  check ((state = 'open') = (handled_by is null)),
  check (state = 'open' or btrim(response) <> '')
);
create function guard_appeal() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.state <> 'open' then
    raise exception 'Khiếu nại đã xử lý' using errcode = 'LM022';
  end if;
  if new.handled_by is not null and exists (
       select 1 from moderation_actions a where a.id = new.action_id and new.handled_by in (a.actor_id, a.user_id)) then
    raise exception 'Người đã xử lý không tự xét khiếu nại' using errcode = 'LM021';
  end if;
  return new;
end $$;
create trigger moderation_appeals_guard before insert or update on moderation_appeals
  for each row execute function guard_appeal();
