-- Dữ liệu mẫu GĐ5, không có người thật. Chạy sau authoring.sql.
-- Cần biến psql `vid` và `vtt`: mã tệp video và phụ đề đã tải vào khóa 47000000-…-01 (khóa này có sẵn từ learning-course.sql).
\set ON_ERROR_STOP on
begin;
insert into lessons(id,version_id,chapter,position,title,minutes,blocks) values
 ('47200000-0000-4000-8000-000000000001','47100000-0000-4000-8000-000000000001','Viết phiếu',1,'Ba phần của một phiếu',5, jsonb_build_array(
   jsonb_build_object('id','mo-dau','type','text','data',jsonb_build_object('doc','{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Xem hết video rồi làm bài nộp. Bạn sẽ dùng đúng ba phần này để viết phiếu của mình."}]}]}'::jsonb)),
   jsonb_build_object('id','video','type','video','data',jsonb_build_object('assetId',:'vid','title','Viết phiếu không phù hợp','captionsId',:'vtt',
     'transcript','Phiếu có ba phần: yêu cầu bị vi phạm, bằng chứng, mô tả sự không phù hợp. Phần yêu cầu ghi rõ tiêu chuẩn và số điều khoản. Phần bằng chứng ghi mã thiết bị, vị trí và thời điểm. Phần mô tả là một câu nói về việc, không nêu tên người có lỗi.',
     'durationSeconds',60,'minPercent',80,'cues','[{"id":"hoi-1","at":36,"prompt":"Bằng chứng nào đủ rõ để người khác kiểm lại?","multiple":false,"options":[{"id":"a","text":"Một thước cặp ở xưởng đã hết hạn","correct":false},{"id":"b","text":"Thước cặp TC-07, tổ gia công, tem hết hạn tháng trước","correct":true}],"explanation":"Có mã thiết bị và vị trí thì người khác tìm được đúng chiếc thước đó."}]'::jsonb))));
insert into lesson_assets(lesson_id,asset_id) values ('47200000-0000-4000-8000-000000000001',:'vid'),('47200000-0000-4000-8000-000000000001',:'vtt') on conflict do nothing;
insert into assignments(id,version_id,title,instructions,rubric,pass_percent,max_submissions,due_days,peer_reviews) values
 ('47300000-0000-4000-8000-000000000001','47100000-0000-4000-8000-000000000001','Viết một phiếu không phù hợp',
  '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Trong xưởng có một thước cặp quá hạn hiệu chuẩn vẫn đang dùng. Viết phiếu không phù hợp đủ ba phần."}]},{"type":"paragraph","content":[{"type":"text","text":"Không nêu tên người. Dài khoảng nửa trang."}]}]}',
  '[{"id":"yeu-cau","label":"Nêu đúng yêu cầu bị vi phạm","maxPoints":3,"hint":"Có tên tiêu chuẩn và số điều khoản"},{"id":"bang-chung","label":"Bằng chứng kiểm lại được","maxPoints":4,"hint":"Có mã thiết bị, vị trí, thời điểm"},{"id":"mo-ta","label":"Mô tả ngắn, nói về việc","maxPoints":3,"hint":"Một câu, không nêu tên người"}]',
  70,3,14,2);
insert into criteria(version_id,position,label,kind,config) values
 ('47100000-0000-4000-8000-000000000001',1,'Bài học','lessons','{}'),
 ('47100000-0000-4000-8000-000000000001',2,'Phiếu không phù hợp','assignment','{"assignmentId":"47300000-0000-4000-8000-000000000001"}');
update course_versions set status='published',published_by='10000000-0000-4000-8000-000000000001',published_at=now() where id='47100000-0000-4000-8000-000000000001';
insert into classes(id,version_id,code,title,capacity,starts_on,ends_on) values
 ('47400000-0000-4000-8000-000000000001','47100000-0000-4000-8000-000000000001','PKPH-01','Viết phiếu không phù hợp, tháng này',10,current_date-6,current_date+20);
insert into class_staff(class_id,user_id,role) values
 ('47400000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','coordinator'),
 ('47400000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002','instructor');
insert into enrollments(id,class_id,user_id,created_at) select ('47'||substr(id::text,3))::uuid,'47400000-0000-4000-8000-000000000001',id,now()-interval '6 days'
 from users where id::text like '39000000-%' and right(id::text,2)::int between 1 and 10;

-- Người 1: bị trả lại, có nháp lần 2. Người 2: chấm chưa đạt, xin phúc khảo. Người 3: đã đạt. Người 4 tới 7: chờ chấm. Còn lại chưa nộp.
insert into submissions(id,assignment_id,enrollment_id,number,state,body,submitted_at,late,max_points,scores,points,passed,feedback,graded_by,graded_at) values
 ('47500000-0000-4000-8000-000000000001','47300000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000001',1,'returned','Thước cặp ở xưởng đã hết hạn hiệu chuẩn. Đề nghị tổ gia công đổi thước khác.',now()-interval '3 days',false,10,null,null,null,'Phiếu chưa nêu điều khoản bị vi phạm và chưa có mã thước. Bổ sung hai ý này rồi nộp lại.','30000000-0000-4000-8000-000000000002',now()-interval '2 days'),
 ('47500000-0000-4000-8000-000000000002','47300000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000002',1,'graded','Yêu cầu: ISO 9001:2015, điều 7.1.5.2.'||chr(10)||'Bằng chứng: thước cặp TC-07, tổ gia công, tem hết hạn.'||chr(10)||'Mô tả: thước cặp TC-07 dùng khi quá hạn hiệu chuẩn.',now()-interval '3 days',false,10,'{"yeu-cau":2,"bang-chung":2,"mo-ta":2}',6,false,'Bằng chứng thiếu thời điểm ghi nhận.','30000000-0000-4000-8000-000000000002',now()-interval '1 day'),
 ('47500000-0000-4000-8000-000000000003','47300000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000003',1,'graded','Yêu cầu: ISO 9001:2015, điều 7.1.5.2, thiết bị đo phải được hiệu chuẩn định kỳ.'||chr(10)||'Bằng chứng: lúc 9 giờ 15 tại tổ gia công, thước cặp TC-07 có tem hết hạn, đang đo chi tiết của lô 114.'||chr(10)||'Mô tả: thước cặp TC-07 được dùng khi đã quá hạn hiệu chuẩn.',now()-interval '2 days',false,10,'{"yeu-cau":3,"bang-chung":4,"mo-ta":2}',9,true,'Rõ và kiểm lại được. Phần mô tả có thể ngắn hơn.','30000000-0000-4000-8000-000000000002',now()-interval '1 day');
insert into submissions(assignment_id,enrollment_id,number,body,max_points) values
 ('47300000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000001',2,'Yêu cầu: ISO 9001:2015, điều 7.1.5.2.',10);
insert into submissions(id,assignment_id,enrollment_id,number,state,body,submitted_at,max_points)
 select ('47500000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid,'47300000-0000-4000-8000-000000000001',('47000000-0000-4000-8000-0000000000'||lpad(n::text,2,'0'))::uuid,1,'submitted',body,now()-make_interval(hours=>50-n*6),10
 from (values (4,'Điều 7.1.5.2 của ISO 9001:2015 yêu cầu hiệu chuẩn thiết bị đo. Tại tổ gia công có thước cặp TC-07 đã hết hạn mà vẫn dùng.'),
  (5,'Yêu cầu: điều 7.1.5.2. Bằng chứng: ảnh tem của thước TC-07, chụp sáng thứ ba. Mô tả: dùng thước quá hạn hiệu chuẩn.'),
  (6,'Thước TC-07 quá hạn. Người dùng thước nói không biết hạn ghi ở đâu.'),
  (7,'ISO 9001:2015, 7.1.5.2. Lúc 10 giờ tại máy tiện số 3, thước TC-07 có tem hết hạn. Thiết bị đo được dùng khi quá hạn hiệu chuẩn.')) v(n,body);
insert into submission_marks(submission_id,marker_id,kind,scores,comment,assigned_at,done_at) values
 ('47500000-0000-4000-8000-000000000003','39000000-0000-4000-8000-000000000001','peer','{"yeu-cau":3,"bang-chung":4,"mo-ta":3}','Có giờ và số lô nên tôi biết phải tìm ở đâu.',now()-interval '40 hours',now()-interval '30 hours'),
 ('47500000-0000-4000-8000-000000000004','39000000-0000-4000-8000-000000000001','peer','{}','',now()-interval '20 hours',null),
 ('47500000-0000-4000-8000-000000000005','39000000-0000-4000-8000-000000000001','peer','{}','',now()-interval '18 hours',null),
 ('47500000-0000-4000-8000-000000000006','39000000-0000-4000-8000-000000000002','peer','{}','',now()-interval '12 hours',null);
insert into evidence(enrollment_id,criterion_id,status,detail) select s.enrollment_id,c.id,(case when s.passed then 'met' else 'failed' end)::evidence_status,jsonb_build_object('score',s.points,'maxScore',s.max_points)
 from submissions s join criteria c on c.version_id='47100000-0000-4000-8000-000000000001' and c.kind='assignment' where s.state='graded' and s.id::text like '47500000-%';

insert into learner_requests(kind,enrollment_id,submission_id,reason) values
 ('assignment','47000000-0000-4000-8000-000000000002','47500000-0000-4000-8000-000000000002','Tôi có ghi tem hết hạn và vị trí. Đề bài không yêu cầu ghi giờ, mong thầy cô xem lại điểm phần bằng chứng.');
insert into learner_requests(kind,enrollment_id,session_id,reason) values
 ('makeup','3a000000-0000-4000-8000-000000000001','38000000-0000-4000-8000-000000000022','Hôm đó tôi đi công tác. Tôi xin học bù buổi này ở lớp kế tiếp.');
insert into learner_requests(kind,enrollment_id,reason,created_at,due_at) values
 ('extension','3b000000-0000-4000-8000-000000000001','Tôi phải trực ca đêm hai tuần, xin thêm thời gian để học xong.',now()-interval '7 days',now()-interval '2 days');
insert into accommodations(enrollment_id,extra_percent,reason,approved_by) values
 ('3b000000-0000-4000-8000-000000000001',25,'Có giấy xác nhận thị lực kém, cần thêm giờ đọc đề.','30000000-0000-4000-8000-000000000001');
insert into waitlist(class_id,email,full_name,added_by,created_at)
 select '47400000-0000-4000-8000-000000000001',email,full_name,'30000000-0000-4000-8000-000000000001',now()-make_interval(hours=>30-right(id::text,2)::int)
 from users where id::text like '39000000-%' and right(id::text,2)::int between 11 and 14;
insert into course_requirements(course_id,requires_id) values ('46100000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000002');

-- Lớp cũ đã công bố: chứng chỉ sắp hết hạn, khảo sát đủ người trả lời.
insert into courses(id,code,title,owner_id,validity_months) values ('47000000-0000-4000-8000-000000000002','NB-SO-CUU','Sơ cứu tại nơi làm việc','10000000-0000-4000-8000-000000000001',24);
insert into course_versions(id,course_id,number) values ('47100000-0000-4000-8000-000000000002','47000000-0000-4000-8000-000000000002',1);
insert into criteria(id,version_id,position,label,kind) values ('47600000-0000-4000-8000-000000000001','47100000-0000-4000-8000-000000000002',1,'Hoàn thành thực hành','manual');
update course_versions set status='published',published_by='10000000-0000-4000-8000-000000000001',published_at=now()-interval '23 months' where id='47100000-0000-4000-8000-000000000002';
insert into classes(id,version_id,code,title,capacity,starts_on,ends_on) values
 ('47400000-0000-4000-8000-000000000002','47100000-0000-4000-8000-000000000002','SC-CU','Sơ cứu tại nơi làm việc, khóa trước',20,current_date-700,current_date-690);
insert into class_staff(class_id,user_id,role) values ('47400000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001','coordinator');
insert into enrollments(id,class_id,user_id,created_at) select ('48'||substr(id::text,3))::uuid,'47400000-0000-4000-8000-000000000002',id,now()-interval '710 days'
 from users where id::text like '39000000-%' and right(id::text,2)::int between 1 and 8;
insert into evidence(enrollment_id,criterion_id,status,recorded_by) select id,'47600000-0000-4000-8000-000000000001','met','30000000-0000-4000-8000-000000000002' from enrollments where id::text like '48000000-%';
insert into decisions(enrollment_id,passed,released_by,released_at) select id,true,'30000000-0000-4000-8000-000000000001',now()-interval '685 days' from enrollments where id::text like '48000000-%';
insert into certificates(public_code,enrollment_id,issued_by,issued_at,expires_on)
 select replace(gen_random_uuid()::text,'-',''),id,'30000000-0000-4000-8000-000000000001',now()-interval '685 days',current_date+45 from enrollments where id::text like '48000000-%';
insert into survey_receipts(enrollment_id,answered_on) select id,current_date-680 from enrollments where id::text like '48000000-%' and right(id::text,2)::int <= 6;
insert into survey_answers(class_id,content,instructor,organisation,usefulness,recommend,comment)
 select '47400000-0000-4000-8000-000000000002',a,b,c,d,r,t from (values (5,5,4,5,9,'Phần ép tim trên hình nộm nên có thêm thời gian.'),(4,5,3,5,8,'Phòng hơi chật khi chia nhóm.'),(5,5,5,5,10,''),(4,4,4,5,9,'Ví dụ sát với xưởng của tôi.'),(3,4,4,4,7,''),(5,5,4,5,10,'')) v(a,b,c,d,r,t);

insert into learning_paths(id,code,title,summary,created_by) values
 ('47700000-0000-4000-8000-000000000001','LT-DGV','Trở thành đánh giá viên nội bộ','Từ nhận thức an toàn tới tự viết được phiếu không phù hợp. Học theo thứ tự, mỗi khóa đạt thì mở khóa sau.','30000000-0000-4000-8000-000000000001');
insert into path_courses(path_id,course_id,position,required) values
 ('47700000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000002',1,true),
 ('47700000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000002',2,true),
 ('47700000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000001',3,true),
 ('47700000-0000-4000-8000-000000000001','47000000-0000-4000-8000-000000000001',4,false);
insert into path_learners(path_id,user_id,due_on,assigned_by) select '47700000-0000-4000-8000-000000000001',id,current_date+60,'30000000-0000-4000-8000-000000000001'
 from users where id::text like '39000000-%' and right(id::text,2)::int between 1 and 12;
commit;
