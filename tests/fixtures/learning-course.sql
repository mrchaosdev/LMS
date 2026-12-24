-- Khóa trống để tải tệp vào trước khi chạy learning.sql.
\set ON_ERROR_STOP on
begin;
insert into courses(id,code,title,owner_id) values ('47000000-0000-4000-8000-000000000001','PKPH','Viết phiếu không phù hợp','10000000-0000-4000-8000-000000000001');
insert into course_versions(id,course_id,number) values ('47100000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000001',1);
commit;
