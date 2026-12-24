-- Mỗi khối phải bị database từ chối đúng mã lỗi. Chạy trên database trống.
\set ON_ERROR_STOP on
begin;
insert into users(id,email,full_name) values
 ('00000000-0000-0000-0000-000000000001','gv@example.test','Giảng viên mẫu'),
 ('00000000-0000-0000-0000-000000000002','hv@example.test','Học viên mẫu');
insert into courses(id,code,title) values ('00000000-0000-0000-0000-0000000000c1','ISO9001-IA','Mẫu');
insert into course_versions(id,course_id,number) values ('00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c1',1);
insert into lessons(version_id,chapter,position,title,blocks) values ('00000000-0000-0000-0000-0000000000a1','1',1,'Bài 1','[]');
insert into criteria(id,version_id,position,label,kind) values ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000a1',1,'Thi','exam');
insert into exams(id,version_id,title,duration_minutes,pass_percent) values ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000a1','Thi',30,70);
insert into questions(id,course_id,kind,topic,difficulty,prompt,options,answer_key) values ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000c1','single','x',1,'{}','[]','["a"]');
update course_versions set status='published', published_at=now();
insert into classes(id,version_id,code,title,capacity,starts_on,ends_on) values ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000a1','L1','Lớp 1',24,'2027-01-01','2027-01-02');
insert into enrollments(id,class_id,user_id) values ('00000000-0000-0000-0000-000000000e01','00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-000000000002');
insert into attempts(id,exam_id,enrollment_id,number,deadline_at,max_score) values ('00000000-0000-0000-0000-000000000a01','00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-000000000e01',1,now()+interval '30 min',1);
insert into attempt_questions select '00000000-0000-0000-0000-000000000a01',id,1,1,kind,prompt,options,answer_key from questions;

create function pg_temp.must_fail(q text, want text) returns void language plpgsql as $$
begin
  begin execute q;
  exception when others then
    if sqlstate = want then return; end if;
    raise exception 'Sai mã lỗi % (cần %) cho: %', sqlstate, want, q;
  end;
  raise exception 'Không bị chặn: %', q;
end $$;

-- Lưu đáp án: bản đến muộn không ghi đè
do $$ declare n int; begin
  insert into answers values ('00000000-0000-0000-0000-000000000a01','00000000-0000-0000-0000-0000000000f1',5,'["b"]');
  insert into answers(attempt_id,question_id,revision,value) values ('00000000-0000-0000-0000-000000000a01','00000000-0000-0000-0000-0000000000f1',4,'["a"]')
    on conflict (attempt_id,question_id) do update set revision=excluded.revision,value=excluded.value where excluded.revision > answers.revision;
  get diagnostics n = row_count;
  if n <> 0 or (select value from answers) <> '["b"]' then raise exception 'Bản cũ đã ghi đè bản mới'; end if;
end $$;
select pg_temp.must_fail($$update lessons set title='đổi'$$,'LM002');
select pg_temp.must_fail($$delete from criteria$$,'LM002');
select pg_temp.must_fail($$update course_versions set status='draft', published_at=null$$,'LM002');
select pg_temp.must_fail($$insert into attempts(exam_id,enrollment_id,number,deadline_at,max_score) values ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-000000000e01',2,now()+interval '1 min',1)$$,'23505');
update attempts set status='submitted', submitted_at=now();
select pg_temp.must_fail($$update answers set revision=6,value='["a"]'$$,'LM003');
update answers set points=0;
update attempts set status='graded', score=0;
-- Hết giờ
insert into attempts(id,exam_id,enrollment_id,number,started_at,deadline_at,max_score) values ('00000000-0000-0000-0000-000000000a02','00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-000000000e01',2,now()-interval '1 hour',now()-interval '1 min',1);
insert into attempt_questions select '00000000-0000-0000-0000-000000000a02',id,1,1,kind,prompt,options,answer_key from questions;
select pg_temp.must_fail($$insert into answers(attempt_id,question_id,revision,value) values ('00000000-0000-0000-0000-000000000a02','00000000-0000-0000-0000-0000000000f1',1,'["a"]')$$,'LM004');
-- Bằng chứng, chứng chỉ, nhật ký
insert into evidence(enrollment_id,criterion_id,status) values ('00000000-0000-0000-0000-000000000e01','00000000-0000-0000-0000-0000000000d1','missing');
select pg_temp.must_fail($$update evidence set status='met'$$,'LM001');
select pg_temp.must_fail($$insert into evidence(enrollment_id,criterion_id,status) values ('00000000-0000-0000-0000-000000000e01','00000000-0000-0000-0000-0000000000d1','exempt')$$,'23514');
select pg_temp.must_fail($$insert into certificates(public_code,enrollment_id,issued_by) values ('aaaaaaaaaaaaaaaaaaaaaaaa','00000000-0000-0000-0000-000000000e01','00000000-0000-0000-0000-000000000001')$$,'LM006');
insert into audit_log(action,entity,entity_id) values ('x','y','z');
select pg_temp.must_fail($$delete from audit_log$$,'LM001');
-- Chỗ: tạo đủ, không đổi tổng, không gán trùng người
insert into organizations(id,name) values ('00000000-0000-0000-0000-000000000091','Doanh nghiệp mẫu');
insert into orders(id,number,organization_id,buyer_id,class_id,seats_total,unit_price_vnd,expires_on) values ('00000000-0000-0000-0000-000000000081','D1','00000000-0000-0000-0000-000000000091','00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000b1',200,1000000,'2027-06-30');
do $$ begin if (select count(*) from seats) <> 200 then raise exception 'Không đủ 200 chỗ'; end if; end $$;
update seats set state='invited', assignee_email='a@example.test' where position=1;
select pg_temp.must_fail($$update seats set state='invited', assignee_email='A@example.test' where position=2$$,'23505');
select pg_temp.must_fail($$update orders set seats_total=300$$,'LM005');
-- GĐ1: công bố, bằng chứng, lớp tự học
insert into course_versions(id,course_id,number) values ('00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000c1',2);
insert into criteria(id,version_id,position,label,kind) values
 ('00000000-0000-0000-0000-0000000000d2','00000000-0000-0000-0000-0000000000a2',1,'Thực hành','practical'),
 ('00000000-0000-0000-0000-0000000000d3','00000000-0000-0000-0000-0000000000a2',2,'Hồ sơ','manual');
insert into classes(id,version_id,code,title,capacity,starts_on,ends_on,kind,access_days) values ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000a2','L2','Lớp tự học',24,'2027-01-01','2027-12-31','self_paced',30);
insert into enrollments(id,class_id,user_id) values ('00000000-0000-0000-0000-000000000e02','00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-000000000002');
do $$ begin if (select expires_at from enrollments where id='00000000-0000-0000-0000-000000000e02') is distinct from now()+interval '30 days' then raise exception 'Sai hạn học riêng'; end if; end $$;
select pg_temp.must_fail($$insert into classes(version_id,code,title,capacity,starts_on,ends_on,kind) values ('00000000-0000-0000-0000-0000000000a2','L3','Thiếu hạn',24,'2027-01-01','2027-12-31','self_paced')$$,'23514');
select pg_temp.must_fail($$insert into evidence(enrollment_id,criterion_id,status) values ('00000000-0000-0000-0000-000000000e02','00000000-0000-0000-0000-0000000000d1','met')$$,'LM009');
insert into evidence(enrollment_id,criterion_id,status,recorded_by) values ('00000000-0000-0000-0000-000000000e02','00000000-0000-0000-0000-0000000000d2','met','00000000-0000-0000-0000-000000000001');
insert into users(id,email,full_name) values ('00000000-0000-0000-0000-000000000003','dp@example.test','Điều phối mẫu');
select pg_temp.must_fail($$insert into decisions(enrollment_id,passed,released_by) values ('00000000-0000-0000-0000-000000000e02',true,'00000000-0000-0000-0000-000000000003')$$,'LM008');
insert into evidence(enrollment_id,criterion_id,status) values ('00000000-0000-0000-0000-000000000e02','00000000-0000-0000-0000-0000000000d3','met');
select pg_temp.must_fail($$insert into decisions(enrollment_id,passed,released_by) values ('00000000-0000-0000-0000-000000000e02',true,'00000000-0000-0000-0000-000000000001')$$,'LM007');
insert into decisions(enrollment_id,passed,released_by) values ('00000000-0000-0000-0000-000000000e02',true,'00000000-0000-0000-0000-000000000003');
select pg_temp.must_fail($$update decisions set passed=false$$,'LM001');
select pg_temp.must_fail($$insert into evidence(enrollment_id,criterion_id,status) values ('00000000-0000-0000-0000-000000000e02','00000000-0000-0000-0000-0000000000d3','failed')$$,'LM010');
insert into certificates(public_code,enrollment_id,issued_by) values ('aaaaaaaaaaaaaaaaaaaaaaaa','00000000-0000-0000-0000-000000000e02','00000000-0000-0000-0000-000000000003');
insert into exams(id,version_id,title,duration_minutes,pass_percent) values ('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-0000000000a2','Thi 2',30,70);
update enrollments set expires_at=now()-interval '1 day' where id='00000000-0000-0000-0000-000000000e02';
select pg_temp.must_fail($$insert into attempts(exam_id,enrollment_id,number,deadline_at,max_score) values ('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-000000000e02',1,now()+interval '1 min',1)$$,'LM013');
-- GĐ2: chỗ học, thư mời, rút học viên, tên trên chứng chỉ
do $$ begin if (select holder_name from certificates where public_code='aaaaaaaaaaaaaaaaaaaaaaaa') is distinct from (select full_name from users where id='00000000-0000-0000-0000-000000000002') then raise exception 'Chứng chỉ thiếu tên lúc cấp'; end if; end $$;
insert into invitations(token_hash,seat_id,expires_at) select sha256('t1'),id,now()+interval '1 day' from seats where position=1;
select pg_temp.must_fail($$insert into invitations(token_hash,seat_id,expires_at) select sha256('t2'),id,now()+interval '1 day' from seats where position=1$$,'23505');
insert into enrollments(id,class_id,user_id) values ('00000000-0000-0000-0000-000000000e03','00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-000000000003');
update seats set state='learning', enrollment_id='00000000-0000-0000-0000-000000000e03' where position=1;
select pg_temp.must_fail($$update seats set assignee_email='khac@example.test' where position=1$$,'LM011');
select pg_temp.must_fail($$update seats set state='unassigned',assignee_email=null,enrollment_id=null where position=1$$,'LM011');
select pg_temp.must_fail($$update seats set state='completed' where position=1$$,'LM012');
select pg_temp.must_fail($$update enrollments set withdrawn_at=now() where id='00000000-0000-0000-0000-000000000e03'$$,'23514');
update enrollments set withdrawn_at=now(), withdraw_reason='Xin nghỉ' where id='00000000-0000-0000-0000-000000000e03';
select pg_temp.must_fail($$insert into evidence(enrollment_id,criterion_id,status) values ('00000000-0000-0000-0000-000000000e03','00000000-0000-0000-0000-0000000000d3','met')$$,'LM014');
-- GĐ3: khóa bản chờ duyệt, một bản nháp mỗi khóa, câu hỏi đã dùng, tệp khóa khác, tiến độ bài tự soạn
select pg_temp.must_fail($$insert into course_versions(course_id,number) values ('00000000-0000-0000-0000-0000000000c1',3)$$,'23505');
select pg_temp.must_fail($$update exams set title='đổi' where id='00000000-0000-0000-0000-0000000000e1'$$,'LM002');
select pg_temp.must_fail($$insert into exam_questions(exam_id,question_id,position,points) values ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000f1',1,1)$$,'LM002');
select pg_temp.must_fail($$update questions set answer_key='["b"]' where id='00000000-0000-0000-0000-0000000000f1'$$,'LM016');
update questions set retired_at=now(), topic='đổi được' where id='00000000-0000-0000-0000-0000000000f1';
insert into questions(id,course_id,kind,topic,difficulty,prompt,options,answer_key) values ('00000000-0000-0000-0000-0000000000f2','00000000-0000-0000-0000-0000000000c1','single','x',1,'{}','[]','["a"]');
insert into exam_questions(exam_id,question_id,position,points) values ('00000000-0000-0000-0000-0000000000e2','00000000-0000-0000-0000-0000000000f2',1,1);
update questions set answer_key='["b"]' where id='00000000-0000-0000-0000-0000000000f2';
insert into lessons(id,version_id,chapter,position,title,blocks) values ('00000000-0000-0000-0000-000000000091','00000000-0000-0000-0000-0000000000a2','1',1,'Bài tự soạn','[]');
insert into courses(id,code,title) values ('00000000-0000-0000-0000-0000000000c2','KHAC','Khóa khác');
insert into assets(id,course_id,kind,file_name,mime,bytes,sha256,storage_prefix,uploaded_by) values ('00000000-0000-0000-0000-000000000071','00000000-0000-0000-0000-0000000000c2','image','a.png','image/png',1,sha256('a'),'a','00000000-0000-0000-0000-000000000001');
select pg_temp.must_fail($$insert into lesson_assets values ('00000000-0000-0000-0000-000000000091','00000000-0000-0000-0000-000000000071')$$,'LM017');
select pg_temp.must_fail($$update course_versions set status='in_review' where id='00000000-0000-0000-0000-0000000000a2'$$,'23514');
update course_versions set status='in_review', submitted_by='00000000-0000-0000-0000-000000000001', submitted_at=now() where id='00000000-0000-0000-0000-0000000000a2';
select pg_temp.must_fail($$update lessons set title='đổi' where id='00000000-0000-0000-0000-000000000091'$$,'LM015');
select pg_temp.must_fail($$update questions set prompt='{"text":"đổi"}' where id='00000000-0000-0000-0000-0000000000f2'$$,'LM016');
select pg_temp.must_fail($$delete from exam_questions where exam_id='00000000-0000-0000-0000-0000000000e2'$$,'LM002');
insert into enrollments(id,class_id,user_id) values ('00000000-0000-0000-0000-000000000e04','00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-000000000001');
insert into lesson_progress(enrollment_id,lesson_id) values ('00000000-0000-0000-0000-000000000e04','00000000-0000-0000-0000-000000000091');
select pg_temp.must_fail($$insert into lesson_progress(enrollment_id,lesson_id) values ('00000000-0000-0000-0000-000000000e01','00000000-0000-0000-0000-000000000091')$$,'LM018');
select pg_temp.must_fail($$insert into lesson_progress(enrollment_id,lesson_id) values ('00000000-0000-0000-0000-000000000e02','00000000-0000-0000-0000-000000000091')$$,'LM013');
-- GĐ5: tiên quyết vòng, bài nộp, phúc khảo, đổi kết quả đã công bố, thêm giờ
insert into courses(id,code,title) values ('00000000-0000-0000-0000-0000000005c1','G5A','Khóa GĐ5'),('00000000-0000-0000-0000-0000000005c2','G5B','Khóa trước'),('00000000-0000-0000-0000-0000000005c3','G5C','Khóa trước nữa');
insert into course_requirements values ('00000000-0000-0000-0000-0000000005c1','00000000-0000-0000-0000-0000000005c2'),('00000000-0000-0000-0000-0000000005c2','00000000-0000-0000-0000-0000000005c3');
select pg_temp.must_fail($$insert into course_requirements values ('00000000-0000-0000-0000-0000000005c3','00000000-0000-0000-0000-0000000005c1')$$,'LM019');
insert into course_versions(id,course_id,number) values ('00000000-0000-0000-0000-0000000005a1','00000000-0000-0000-0000-0000000005c1',1);
insert into criteria(id,version_id,position,label,kind) values ('00000000-0000-0000-0000-0000000005d1','00000000-0000-0000-0000-0000000005a1',1,'Bài nộp','assignment');
select pg_temp.must_fail($$insert into assignments(version_id,title,template_id) values ('00000000-0000-0000-0000-0000000005a1','Bài','00000000-0000-0000-0000-000000000071')$$,'LM017');
insert into assignments(id,version_id,title) values ('00000000-0000-0000-0000-0000000005b1','00000000-0000-0000-0000-0000000005a1','Báo cáo đánh giá');
insert into exams(id,version_id,title,duration_minutes,pass_percent) values ('00000000-0000-0000-0000-0000000005e1','00000000-0000-0000-0000-0000000005a1','Thi',30,70);
insert into exam_draws values ('00000000-0000-0000-0000-0000000005e1',1,'An toàn',null,5,1);
insert into lessons(id,version_id,chapter,position,title,blocks) values ('00000000-0000-0000-0000-000000000591','00000000-0000-0000-0000-0000000005a1','1',1,'Bài có video','[]');
update course_versions set status='published',published_at=now() where id='00000000-0000-0000-0000-0000000005a1';
select pg_temp.must_fail($$update assignments set title='đổi' where id='00000000-0000-0000-0000-0000000005b1'$$,'LM002');
select pg_temp.must_fail($$delete from exam_draws where exam_id='00000000-0000-0000-0000-0000000005e1'$$,'LM002');
insert into classes(id,version_id,code,title,capacity,starts_on,ends_on) values ('00000000-0000-0000-0000-0000000005f1','00000000-0000-0000-0000-0000000005a1','G5L','Lớp GĐ5',24,'2027-01-01','2027-12-31');
insert into enrollments(id,class_id,user_id) values ('00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-0000000005f1','00000000-0000-0000-0000-000000000002');
insert into video_progress(enrollment_id,lesson_id,block_id,watched) values ('00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-000000000591','v','{[0,10)}');
update video_progress set watched = watched + '{[5,20),[30,40)}' where block_id='v';
do $$ begin if (select seconds_in(watched) from video_progress where block_id='v') <> 30 then raise exception 'Sai số giây đã xem'; end if; end $$;
select pg_temp.must_fail($$insert into video_progress(enrollment_id,lesson_id,block_id) values ('00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-000000000091','v')$$,'LM018');
insert into submissions(id,assignment_id,enrollment_id,number,max_points) values ('00000000-0000-0000-0000-000000000511','00000000-0000-0000-0000-0000000005b1','00000000-0000-0000-0000-000000000501',1,10);
select pg_temp.must_fail($$insert into submissions(assignment_id,enrollment_id,number,max_points) values ('00000000-0000-0000-0000-0000000005b1','00000000-0000-0000-0000-000000000501',2,10)$$,'23505');
select pg_temp.must_fail($$insert into submissions(assignment_id,enrollment_id,number,max_points) values ('00000000-0000-0000-0000-0000000005b1','00000000-0000-0000-0000-000000000e01',1,10)$$,'LM020');
insert into submission_files(submission_id,file_name,mime,bytes,storage_prefix) values ('00000000-0000-0000-0000-000000000511','a.pdf','application/pdf',1,'nop-a');
update submissions set state='submitted', submitted_at=now() where id='00000000-0000-0000-0000-000000000511';
select pg_temp.must_fail($$update submissions set body='sửa sau khi nộp' where id='00000000-0000-0000-0000-000000000511'$$,'LM003');
select pg_temp.must_fail($$delete from submission_files where storage_prefix='nop-a'$$,'LM003');
select pg_temp.must_fail($$insert into submission_marks(submission_id,marker_id,kind) values ('00000000-0000-0000-0000-000000000511','00000000-0000-0000-0000-000000000002','peer')$$,'LM021');
select pg_temp.must_fail($$update submissions set state='graded',points=9,passed=true,graded_at=now(),graded_by='00000000-0000-0000-0000-000000000002' where id='00000000-0000-0000-0000-000000000511'$$,'LM021');
update submissions set state='graded',points=5,passed=false,graded_at=now(),graded_by='00000000-0000-0000-0000-000000000001' where id='00000000-0000-0000-0000-000000000511';
select pg_temp.must_fail($$update submissions set points=9,passed=true where id='00000000-0000-0000-0000-000000000511'$$,'LM023');
insert into evidence(enrollment_id,criterion_id,status,recorded_by) values ('00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-0000000005d1','failed','00000000-0000-0000-0000-000000000001');
insert into decisions(enrollment_id,passed,released_by) values ('00000000-0000-0000-0000-000000000501',false,'00000000-0000-0000-0000-000000000003');
insert into learner_requests(id,kind,enrollment_id,submission_id,reason) values ('00000000-0000-0000-0000-000000000521','assignment','00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-000000000511','Tiêu chí hai chấm thiếu trang phụ lục');
select pg_temp.must_fail($$insert into learner_requests(kind,enrollment_id,submission_id,reason) values ('assignment','00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-000000000511','Gửi lần hai cho cùng một bài')$$,'23505');
select pg_temp.must_fail($$update learner_requests set state='accepted',handled_at=now(),handled_by='00000000-0000-0000-0000-000000000001' where id='00000000-0000-0000-0000-000000000521'$$,'LM021');
select pg_temp.must_fail($$update learner_requests set state='rejected',handled_at=now(),handled_by='00000000-0000-0000-0000-000000000003' where id='00000000-0000-0000-0000-000000000521'$$,'23514');
select pg_temp.must_fail($$update decisions set passed=true,request_id='00000000-0000-0000-0000-000000000521' where enrollment_id='00000000-0000-0000-0000-000000000501'$$,'LM001');
update learner_requests set state='accepted',handled_at=now(),handled_by='00000000-0000-0000-0000-000000000003' where id='00000000-0000-0000-0000-000000000521';
select pg_temp.must_fail($$update learner_requests set state='rejected',response='đổi ý' where id='00000000-0000-0000-0000-000000000521'$$,'LM022');
select pg_temp.must_fail($$insert into evidence(enrollment_id,criterion_id,status) values ('00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-0000000005d1','met')$$,'LM010');
set local lms.request_id = '00000000-0000-0000-0000-000000000521';
select pg_temp.must_fail($$update submissions set points=8,passed=true where id='00000000-0000-0000-0000-000000000511'$$,'LM023');
insert into grade_changes(request_id,submission_id,old_points,new_points,old_passed,new_passed,changed_by) values ('00000000-0000-0000-0000-000000000521','00000000-0000-0000-0000-000000000511',5,8,false,true,'00000000-0000-0000-0000-000000000003');
update submissions set points=8,passed=true where id='00000000-0000-0000-0000-000000000511';
insert into evidence(enrollment_id,criterion_id,status) values ('00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-0000000005d1','met');
update decisions set passed=true,request_id='00000000-0000-0000-0000-000000000521',released_by='00000000-0000-0000-0000-000000000003',released_at=now() where enrollment_id='00000000-0000-0000-0000-000000000501';
select pg_temp.must_fail($$update decisions set passed=false where enrollment_id='00000000-0000-0000-0000-000000000501'$$,'LM001');
select pg_temp.must_fail($$delete from grade_changes$$,'LM001');
do $$ begin
  if (select count(*) from decision_history where not passed) <> 1 then raise exception 'Mất kết quả cũ'; end if;
  if not exists (select 1 from course_passes where course_id='00000000-0000-0000-0000-0000000005c1' and user_id='00000000-0000-0000-0000-000000000002') then raise exception 'Đạt khóa mà không tính'; end if;
end $$;
select pg_temp.must_fail($$insert into accommodations(enrollment_id,extra_percent,reason,approved_by) values ('00000000-0000-0000-0000-000000000501',25,'Cần thêm giờ để đọc đề','00000000-0000-0000-0000-000000000002')$$,'LM021');
insert into certificates(public_code,enrollment_id,issued_by,holder_name) values ('bbbbbbbbbbbbbbbbbbbbbbbb','00000000-0000-0000-0000-000000000501','00000000-0000-0000-0000-000000000003','Tên Đã Sửa');
do $$ begin if (select holder_name from certificates where public_code='bbbbbbbbbbbbbbbbbbbbbbbb') <> 'Tên Đã Sửa' then raise exception 'Cấp lại bị ghi đè tên'; end if; end $$;
-- GĐ6: sổ điểm, thử thách, nội dung, kiểm duyệt. Người 02 là học viên của ghi danh 501.
do $$ declare u uuid := '00000000-0000-0000-0000-000000000002'; got int; begin
  if not exists (select 1 from profiles where user_id = u) then raise exception 'Người mới không có trang cá nhân'; end if;
  got := award_points(u, 'course_passed', 'course:x'); if got <> 100 then raise exception 'Cộng sai: %', got; end if;
  got := award_points(u, 'course_passed', 'course:x'); if got <> 0 then raise exception 'Cộng trùng: %', got; end if;
  for i in 1..4 loop perform award_points(u, 'scorm_done', 'scorm:' || i); end loop;
  got := award_points(u, 'answer_accepted', 'a1') + award_points(u, 'answer_accepted', 'a2') + award_points(u, 'answer_accepted', 'a3')
       + award_points(u, 'answer_accepted', 'a4') + award_points(u, 'answer_accepted', 'a5');
  if got <> 60 then raise exception 'Vượt trần ngày: %', got; end if;
  if (select (total, level) from point_totals where user_id = u) is distinct from (180, 2) then raise exception 'Sai tổng hoặc cấp'; end if;
  got := reverse_points(u, 'course_passed', 'course:x', 'thu hồi'); if got <> -100 then raise exception 'Thu hồi sai: %', got; end if;
  if reverse_points(u, 'course_passed', 'course:x', 'thu hồi') <> 0 then raise exception 'Thu hồi hai lần'; end if;
  if (select (total, level) from point_totals where user_id = u) is distinct from (80, 2) then raise exception 'Trừ điểm làm tụt cấp hoặc sai tổng'; end if;
  if award_points(u, 'course_passed', 'course:x') <> 0 then raise exception 'Thu hồi rồi cộng lại được'; end if;
end $$;
select pg_temp.must_fail($$update point_entries set points=999$$,'LM001');
select pg_temp.must_fail($$delete from point_entries$$,'LM001');
select pg_temp.must_fail($$insert into point_entries(user_id,rule,source,points,reverses) select user_id,rule,source,-1,id from point_entries where source='a1'$$,'LM024');
insert into challenges(id,title,starts_at,ends_at,created_by) values ('00000000-0000-0000-0000-000000000601','Đang chạy',now()-interval '1 day',now()+interval '1 day','00000000-0000-0000-0000-000000000003'),('00000000-0000-0000-0000-000000000602','Đã hết',now()-interval '2 days',now()-interval '1 day','00000000-0000-0000-0000-000000000003');
insert into challenge_members(challenge_id,user_id) values ('00000000-0000-0000-0000-000000000601','00000000-0000-0000-0000-000000000002');
select pg_temp.must_fail($$insert into challenge_members(challenge_id,user_id) values ('00000000-0000-0000-0000-000000000602','00000000-0000-0000-0000-000000000002')$$,'LM025');
insert into threads(id,kind,class_id,author_id,title,body) select '00000000-0000-0000-0000-000000000611','question',class_id,user_id,'Câu hỏi mẫu','Nội dung' from enrollments where id='00000000-0000-0000-0000-000000000501';
insert into threads(id,kind,author_id,title,body,state) values ('00000000-0000-0000-0000-000000000612','article','00000000-0000-0000-0000-000000000002','Bài viết mẫu','Nội dung','pending');
select pg_temp.must_fail($$insert into threads(kind,class_id,lesson_id,author_id,title,body) select 'question',e.class_id,l.id,e.user_id,'Sai bài','x' from enrollments e, lessons l join course_versions v on v.id=l.version_id where e.id='00000000-0000-0000-0000-000000000501' and l.version_id <> (select version_id from classes where id=e.class_id) limit 1$$,'LM027');
insert into replies(id,thread_id,author_id,body) values ('00000000-0000-0000-0000-000000000621','00000000-0000-0000-0000-000000000611','00000000-0000-0000-0000-000000000003','Trả lời'),('00000000-0000-0000-0000-000000000622','00000000-0000-0000-0000-000000000612','00000000-0000-0000-0000-000000000003','Ở bài khác');
insert into replies(id,thread_id,parent_id,author_id,body) values ('00000000-0000-0000-0000-000000000623','00000000-0000-0000-0000-000000000611','00000000-0000-0000-0000-000000000621','00000000-0000-0000-0000-000000000002','Cảm ơn');
select pg_temp.must_fail($$insert into replies(thread_id,parent_id,author_id,body) values ('00000000-0000-0000-0000-000000000611','00000000-0000-0000-0000-000000000623','00000000-0000-0000-0000-000000000002','Tầng ba')$$,'LM027');
select pg_temp.must_fail($$update threads set accepted_reply_id='00000000-0000-0000-0000-000000000622' where id='00000000-0000-0000-0000-000000000611'$$,'23503');
update threads set body='Đã sửa', edited_at=now() where id='00000000-0000-0000-0000-000000000611';
do $$ begin if (select body from content_revisions where thread_id='00000000-0000-0000-0000-000000000611') <> 'Nội dung' then raise exception 'Mất bản cũ'; end if; end $$;
insert into reactions(user_id,reply_id,kind) values ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000621','like');
select pg_temp.must_fail($$insert into reactions(user_id,reply_id,kind) values ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000621','thanks')$$,'23505');
select pg_temp.must_fail($$insert into course_reviews(course_id,enrollment_id,author_id,stars) select v.course_id,e.id,'00000000-0000-0000-0000-000000000001',5 from enrollments e join classes c on c.id=e.class_id join course_versions v on v.id=c.version_id where e.id='00000000-0000-0000-0000-000000000501'$$,'LM027');
select pg_temp.must_fail($$insert into moderation_actions(kind,user_id,muted_until,reason,actor_id) values ('mute','00000000-0000-0000-0000-000000000003',now()+interval '1 day','Tự khóa mình','00000000-0000-0000-0000-000000000003')$$,'23514');
insert into moderation_actions(id,kind,user_id,muted_until,reason,actor_id) values ('00000000-0000-0000-0000-000000000631','mute','00000000-0000-0000-0000-000000000002',now()+interval '1 day','Đăng quảng cáo','00000000-0000-0000-0000-000000000003');
update profiles set muted_until=now()+interval '1 day' where user_id='00000000-0000-0000-0000-000000000002';
select pg_temp.must_fail($$insert into replies(thread_id,author_id,body) values ('00000000-0000-0000-0000-000000000611','00000000-0000-0000-0000-000000000002','Vẫn đăng')$$,'LM026');
update threads set state='hidden' where id='00000000-0000-0000-0000-000000000611';
insert into moderation_appeals(id,action_id,body) values ('00000000-0000-0000-0000-000000000632','00000000-0000-0000-0000-000000000631','Tôi không đăng quảng cáo');
select pg_temp.must_fail($$update moderation_appeals set state='rejected',response='không',handled_at=now(),handled_by='00000000-0000-0000-0000-000000000003' where id='00000000-0000-0000-0000-000000000632'$$,'LM021');
rollback;
\echo LUAT_DATABASE_DAT
