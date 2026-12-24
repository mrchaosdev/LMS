-- 1.000 học viên mẫu và một đề 20 câu cho bài tải. Chạy sau base.sql.
\set ON_ERROR_STOP on
begin;
insert into courses(id,code,title) values ('20000000-0000-4000-8000-000000000001','TAI-01','Khóa thử tải') on conflict do nothing;
insert into course_versions(id,course_id,number) values ('20000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001',1) on conflict do nothing;
insert into exams(id,version_id,title,duration_minutes,pass_percent,max_attempts) values
 ('20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000002','Đề thử tải',60,70,1000) on conflict do nothing;
insert into questions(id,course_id,kind,topic,difficulty,prompt,options,answer_key)
 select ('21000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,'20000000-0000-4000-8000-000000000001','single','Tải',1,
  jsonb_build_object('text','Câu mẫu '||g),'[{"id":"a","text":"A"},{"id":"b","text":"B"},{"id":"c","text":"C"},{"id":"d","text":"D"}]','["a"]'
 from generate_series(1,20) g on conflict do nothing;
insert into exam_questions(exam_id,question_id,position,points)
 select '20000000-0000-4000-8000-000000000003',('21000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,g,5 from generate_series(1,20) g on conflict do nothing;
update course_versions set status='published',published_at=now() where id='20000000-0000-4000-8000-000000000002' and status='draft';
insert into classes(id,version_id,code,title,capacity,starts_on,ends_on) values
 ('20000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000002','TAI-01','Lớp thử tải',1000,current_date,current_date+30) on conflict do nothing;
insert into users(id,email,full_name)
 select ('22000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,'tai-'||g||'@example.test','Học viên tải '||g from generate_series(1,1000) g on conflict do nothing;
insert into sessions(token_hash,user_id,expires_at)
 select sha256(convert_to('load-'||g,'UTF8')),('22000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,now()+interval '30 days' from generate_series(1,1000) g
 on conflict (token_hash) do update set expires_at=excluded.expires_at;
insert into enrollments(id,class_id,user_id)
 select ('23000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,'20000000-0000-4000-8000-000000000004',('22000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid
 from generate_series(1,1000) g on conflict do nothing;
commit;
