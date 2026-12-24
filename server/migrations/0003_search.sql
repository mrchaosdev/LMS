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
