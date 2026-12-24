-- Dữ liệu mẫu, không có người thật. Chạy lại nhiều lần vẫn ra một kết quả.
-- Token phiên mẫu là chuỗi công khai, chỉ dùng trên máy phát triển.
\set ON_ERROR_STOP on
begin;
insert into users(id,email,full_name) values
 ('10000000-0000-4000-8000-000000000001','chu-khoa@example.test','Chủ khóa học mẫu'),
 ('10000000-0000-4000-8000-000000000002','hoc-vien-scorm@example.test','Học viên SCORM mẫu')
on conflict do nothing;
insert into memberships(user_id,role) values
 ('10000000-0000-4000-8000-000000000001','course_owner'),
 ('10000000-0000-4000-8000-000000000002','learner') on conflict do nothing;
insert into sessions(token_hash,user_id,mfa_at,expires_at) values
 (sha256('e2e-owner'),'10000000-0000-4000-8000-000000000001',now(),now()+interval '30 days'),
 (sha256('e2e-learner'),'10000000-0000-4000-8000-000000000002',null,now()+interval '30 days')
on conflict (token_hash) do update set expires_at=excluded.expires_at;
commit;
