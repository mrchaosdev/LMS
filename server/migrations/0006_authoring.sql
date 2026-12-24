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

-- Bản đang chờ duyệt cũng khóa: người duyệt phải xuất bản đúng thứ đã đọc.
create or replace function guard_published_content() returns trigger language plpgsql as $$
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
