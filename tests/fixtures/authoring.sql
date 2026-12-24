-- Dữ liệu mẫu GĐ3, không có người thật. Chạy sau catalog.sql.
-- Chủ khóa thứ hai để duyệt chéo, và một khóa nội bộ còn trống để soạn thử.
\set ON_ERROR_STOP on
begin;
insert into users(id,email,full_name) values ('46000000-0000-4000-8000-000000000001','nguoi-duyet@example.test','Đinh Hoài Nam');
insert into memberships(user_id,role) values ('46000000-0000-4000-8000-000000000001','course_owner');
insert into sessions(token_hash,user_id,mfa_at,expires_at) values
 (sha256('e2e-nguoi-duyet'),'46000000-0000-4000-8000-000000000001',now(),now()+interval '30 days');
insert into courses(id,code,title,owner_id) values
 ('46100000-0000-4000-8000-000000000001','NB-LAM-VIEC-CAO','An toàn khi làm việc trên cao','10000000-0000-4000-8000-000000000001');
insert into course_versions(id,course_id,number,created_by) values
 ('46200000-0000-4000-8000-000000000001','46100000-0000-4000-8000-000000000001',1,'10000000-0000-4000-8000-000000000001');
commit;
