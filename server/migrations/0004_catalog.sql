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
