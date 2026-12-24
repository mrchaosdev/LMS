-- Dữ liệu mẫu GĐ1, không có người thật. Chạy sau base.sql, cần biến psql `pkg` là mã gói SCORM đã nhập.
-- Lớp 1: trống, cho bài test từ ghi danh tới chứng chỉ. Lớp 2: 24 người đang dở, để xem thử. Lớp 3: tự học, có tự luận.
\set ON_ERROR_STOP on
begin;
insert into users(id,email,full_name) values
 ('30000000-0000-4000-8000-000000000001','dieu-phoi@example.test','Nguyễn Thu Hà'),
 ('30000000-0000-4000-8000-000000000002','giang-vien@example.test','Trần Quốc Bảo'),
 ('30000000-0000-4000-8000-000000000003','quan-tri@example.test','Lê Văn Quản'),
 ('30000000-0000-4000-8000-000000000004','dieu-phoi-2@example.test','Phan Minh Tú');
insert into memberships(user_id,role) values ('30000000-0000-4000-8000-000000000001','coordinator'), ('30000000-0000-4000-8000-000000000002','instructor'), ('30000000-0000-4000-8000-000000000003','admin'), ('30000000-0000-4000-8000-000000000004','coordinator');
insert into sessions(token_hash,user_id,mfa_at,expires_at) values
 (sha256('e2e-dieu-phoi'),'30000000-0000-4000-8000-000000000001',now(),now()+interval '30 days'),
 (sha256('e2e-giang-vien'),'30000000-0000-4000-8000-000000000002',now(),now()+interval '30 days'),
 (sha256('e2e-quan-tri'),'30000000-0000-4000-8000-000000000003',now(),now()+interval '30 days'),
 (sha256('e2e-dieu-phoi-2'),'30000000-0000-4000-8000-000000000004',now(),now()+interval '30 days');
insert into courses(id,code,title,owner_id) values
 ('31000000-0000-4000-8000-000000000001','ISO9001-IA','Đánh giá viên nội bộ ISO 9001:2015','10000000-0000-4000-8000-000000000001'),
 ('31000000-0000-4000-8000-000000000002','ISO45001-NT','Nhận thức an toàn theo ISO 45001:2018','10000000-0000-4000-8000-000000000001');
insert into course_versions(id,course_id,number) values ('32000000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000001',1), ('32000000-0000-4000-8000-000000000002','31000000-0000-4000-8000-000000000002',1);
insert into lessons(id,version_id,chapter,position,title,scorm_package_id) values
 ('33000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001','Trước khi tới lớp',1,'Bằng chứng đánh giá là gì',:'pkg'),
 ('33000000-0000-4000-8000-000000000002','32000000-0000-4000-8000-000000000002','Tự học',1,'Nhận diện mối nguy',:'pkg');
insert into criteria(id,version_id,position,label,kind,config) values
 ('34000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001',1,'Bài học','lessons','{}'),
 ('34000000-0000-4000-8000-000000000002','32000000-0000-4000-8000-000000000001',2,'Chuyên cần','attendance','{"minPercent":100}'),
 ('34000000-0000-4000-8000-000000000003','32000000-0000-4000-8000-000000000001',3,'Thực hành','practical','{}'),
 ('34000000-0000-4000-8000-000000000004','32000000-0000-4000-8000-000000000001',4,'Bài thi','exam','{"examId": "35000000-0000-4000-8000-000000000001"}'),
 ('34000000-0000-4000-8000-000000000005','32000000-0000-4000-8000-000000000001',5,'Hồ sơ','manual','{}'),
 ('34000000-0000-4000-8000-000000000006','32000000-0000-4000-8000-000000000002',1,'Bài học','lessons','{}'),
 ('34000000-0000-4000-8000-000000000007','32000000-0000-4000-8000-000000000002',2,'Bài thi','exam','{"examId": "35000000-0000-4000-8000-000000000002"}');
insert into exams(id,version_id,title,duration_minutes,pass_percent,max_attempts) values
 ('35000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001','Thi cuối khóa ISO 9001',45,70,2),
 ('35000000-0000-4000-8000-000000000002','32000000-0000-4000-8000-000000000002','Bài kiểm tra an toàn',20,60,3);
insert into questions(id,course_id,kind,topic,difficulty,prompt,options,answer_key) values
 ('36000000-0000-4000-8000-000000000001','31000000-0000-4000-8000-000000000001','single','Đánh giá',2,'{"text": "Bằng chứng đánh giá phải có đặc điểm nào?"}','[{"id": "a", "text": "Kiểm chứng được"}, {"id": "b", "text": "Do lãnh đạo cung cấp"}, {"id": "c", "text": "Luôn là văn bản"}, {"id": "d", "text": "Có chữ ký của khách hàng"}]','["a"]'),
 ('36000000-0000-4000-8000-000000000002','31000000-0000-4000-8000-000000000001','single','Đánh giá',2,'{"text": "Điều khoản nào của ISO 9001:2015 nói về đánh giá nội bộ?"}','[{"id": "a", "text": "7.5"}, {"id": "b", "text": "8.4"}, {"id": "c", "text": "9.2"}, {"id": "d", "text": "10.2"}]','["c"]'),
 ('36000000-0000-4000-8000-000000000003','31000000-0000-4000-8000-000000000001','single','Đánh giá',2,'{"text": "Đánh giá viên nội bộ không nên đánh giá công việc nào?"}','[{"id": "a", "text": "Công việc của phòng khác"}, {"id": "b", "text": "Công việc của chính mình"}, {"id": "c", "text": "Công việc mới triển khai"}, {"id": "d", "text": "Công việc đã được đánh giá năm trước"}]','["b"]'),
 ('36000000-0000-4000-8000-000000000004','31000000-0000-4000-8000-000000000001','single','Đánh giá',2,'{"text": "Câu hỏi nào giúp thu được nhiều thông tin nhất?"}','[{"id": "a", "text": "Anh có làm đúng quy trình không?"}, {"id": "b", "text": "Quy trình này tốt chứ?"}, {"id": "c", "text": "Anh cho xem lần gần nhất làm việc này như thế nào?"}, {"id": "d", "text": "Mọi thứ ổn phải không?"}]','["c"]'),
 ('36000000-0000-4000-8000-000000000005','31000000-0000-4000-8000-000000000001','multiple','Đánh giá',2,'{"text": "Phiếu không phù hợp cần nêu gì? Chọn mọi ý đúng."}','[{"id": "a", "text": "Yêu cầu bị vi phạm"}, {"id": "b", "text": "Bằng chứng"}, {"id": "c", "text": "Tên người có lỗi"}, {"id": "d", "text": "Mô tả sự không phù hợp"}]','["a", "b", "d"]'),
 ('36000000-0000-4000-8000-000000000006','31000000-0000-4000-8000-000000000001','single','Đánh giá',2,'{"text": "Hành động khắc phục nhằm mục đích gì?"}','[{"id": "a", "text": "Sửa sản phẩm lỗi"}, {"id": "b", "text": "Loại bỏ nguyên nhân để không lặp lại"}, {"id": "c", "text": "Phạt người vi phạm"}, {"id": "d", "text": "Đóng hồ sơ đúng hạn"}]','["b"]'),
 ('36000000-0000-4000-8000-000000000007','31000000-0000-4000-8000-000000000001','multiple','Đánh giá',2,'{"text": "Những nguồn nào là bằng chứng? Chọn mọi ý đúng."}','[{"id": "a", "text": "Hồ sơ"}, {"id": "b", "text": "Quan sát tại hiện trường"}, {"id": "c", "text": "Lời đồn"}, {"id": "d", "text": "Phỏng vấn người làm việc"}]','["a", "b", "d"]'),
 ('36000000-0000-4000-8000-000000000008','31000000-0000-4000-8000-000000000001','single','Đánh giá',2,'{"text": "Phạm vi đánh giá được xác định khi nào?"}','[{"id": "a", "text": "Khi lập kế hoạch"}, {"id": "b", "text": "Khi họp kết thúc"}, {"id": "c", "text": "Sau khi viết báo cáo"}, {"id": "d", "text": "Khi có khiếu nại"}]','["a"]'),
 ('36000000-0000-4000-8000-000000000009','31000000-0000-4000-8000-000000000001','single','Đánh giá',2,'{"text": "Cách chọn mẫu nào hợp lý?"}','[{"id": "a", "text": "Mẫu do bên được đánh giá chọn sẵn"}, {"id": "b", "text": "Mẫu đánh giá viên tự chọn theo rủi ro"}, {"id": "c", "text": "Chỉ mẫu mới nhất"}, {"id": "d", "text": "Không cần chọn mẫu"}]','["b"]'),
 ('36000000-0000-4000-8000-000000000010','31000000-0000-4000-8000-000000000001','single','Đánh giá',2,'{"text": "Kết luận đánh giá dựa trên điều gì?"}','[{"id": "a", "text": "Ấn tượng chung"}, {"id": "b", "text": "Ý kiến trưởng đoàn"}, {"id": "c", "text": "Bằng chứng so với chuẩn mực"}, {"id": "d", "text": "Số trang tài liệu"}]','["c"]'),
 ('36000000-0000-4000-8000-000000000011','31000000-0000-4000-8000-000000000002','single','An toàn',1,'{"text": "Biện pháp nào cần nghĩ tới đầu tiên?"}','[{"id": "a", "text": "Loại bỏ mối nguy"}, {"id": "b", "text": "Phát găng tay"}, {"id": "c", "text": "Đặt biển báo"}]','["a"]'),
 ('36000000-0000-4000-8000-000000000012','31000000-0000-4000-8000-000000000002','written','An toàn',2,'{"text": "Mô tả một mối nguy ở nơi làm việc của bạn và cách kiểm soát."}','[]',null);
insert into exam_questions(exam_id,question_id,position,points) values
 ('35000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000001',1,10),
 ('35000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000002',2,10),
 ('35000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000003',3,10),
 ('35000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000004',4,10),
 ('35000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000005',5,10),
 ('35000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000006',6,10),
 ('35000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000007',7,10),
 ('35000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000008',8,10),
 ('35000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000009',9,10),
 ('35000000-0000-4000-8000-000000000001','36000000-0000-4000-8000-000000000010',10,10),
 ('35000000-0000-4000-8000-000000000002','36000000-0000-4000-8000-000000000011',1,4),
 ('35000000-0000-4000-8000-000000000002','36000000-0000-4000-8000-000000000012',2,6);
update course_versions set status='published', published_at=now() where id in ('32000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000002');
insert into classes(id,version_id,code,title,capacity,starts_on,ends_on,kind,access_days) values
 ('37000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000001','HN-9001-01','Đánh giá viên nội bộ ISO 9001, tháng 1',24,current_date-3,current_date+7,'scheduled',null),
 ('37000000-0000-4000-8000-000000000002','32000000-0000-4000-8000-000000000001','HN-9001-MAU','Đánh giá viên nội bộ ISO 9001, lớp xem thử',24,current_date-10,current_date-7,'scheduled',null),
 ('37000000-0000-4000-8000-000000000003','32000000-0000-4000-8000-000000000002','TH-45001','An toàn ISO 45001, tự học',500,current_date-30,current_date+335,'self_paced',30);
insert into class_staff(class_id,user_id,role) values ('37000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','coordinator'), ('37000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000002','instructor'), ('37000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001','coordinator'), ('37000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','instructor'), ('37000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000001','coordinator'), ('37000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000002','instructor');
insert into class_sessions(id,class_id,starts_at,ends_at,venue) values
 ('38000000-0000-4000-8000-000000000011','37000000-0000-4000-8000-000000000001',current_date+-3+time '08:30' at time zone 'Asia/Ho_Chi_Minh',current_date+-3+time '16:30' at time zone 'Asia/Ho_Chi_Minh','Phòng 2, Hà Nội'),
 ('38000000-0000-4000-8000-000000000012','37000000-0000-4000-8000-000000000001',current_date+-2+time '08:30' at time zone 'Asia/Ho_Chi_Minh',current_date+-2+time '16:30' at time zone 'Asia/Ho_Chi_Minh','Phòng 2, Hà Nội'),
 ('38000000-0000-4000-8000-000000000013','37000000-0000-4000-8000-000000000001',current_date+-1+time '08:30' at time zone 'Asia/Ho_Chi_Minh',current_date+-1+time '16:30' at time zone 'Asia/Ho_Chi_Minh','Phòng 2, Hà Nội'),
 ('38000000-0000-4000-8000-000000000021','37000000-0000-4000-8000-000000000002',current_date+-10+time '08:30' at time zone 'Asia/Ho_Chi_Minh',current_date+-10+time '16:30' at time zone 'Asia/Ho_Chi_Minh','Phòng 2, Hà Nội'),
 ('38000000-0000-4000-8000-000000000022','37000000-0000-4000-8000-000000000002',current_date+-9+time '08:30' at time zone 'Asia/Ho_Chi_Minh',current_date+-9+time '16:30' at time zone 'Asia/Ho_Chi_Minh','Phòng 2, Hà Nội'),
 ('38000000-0000-4000-8000-000000000023','37000000-0000-4000-8000-000000000002',current_date+-8+time '08:30' at time zone 'Asia/Ho_Chi_Minh',current_date+-8+time '16:30' at time zone 'Asia/Ho_Chi_Minh','Phòng 2, Hà Nội');
insert into users(id,email,full_name) values
 ('39000000-0000-4000-8000-000000000001','hoc-vien-1@example.test','Lê Minh Khôi'),
 ('39000000-0000-4000-8000-000000000002','hoc-vien-2@example.test','Phạm Thị Ngọc Ánh'),
 ('39000000-0000-4000-8000-000000000003','hoc-vien-3@example.test','Đỗ Hữu Thắng'),
 ('39000000-0000-4000-8000-000000000004','hoc-vien-4@example.test','Vũ Thị Hiền'),
 ('39000000-0000-4000-8000-000000000005','hoc-vien-5@example.test','Nguyễn Văn Kỳ'),
 ('39000000-0000-4000-8000-000000000006','hoc-vien-6@example.test','Hoàng Đức Nghĩa'),
 ('39000000-0000-4000-8000-000000000007','hoc-vien-7@example.test','Bùi Thanh Tùng'),
 ('39000000-0000-4000-8000-000000000008','hoc-vien-8@example.test','Đặng Thùy Linh'),
 ('39000000-0000-4000-8000-000000000009','hoc-vien-9@example.test','Ngô Quang Huy'),
 ('39000000-0000-4000-8000-000000000010','hoc-vien-10@example.test','Trịnh Mỹ Duyên'),
 ('39000000-0000-4000-8000-000000000011','hoc-vien-11@example.test','Lý Gia Bảo'),
 ('39000000-0000-4000-8000-000000000012','hoc-vien-12@example.test','Dương Khánh Vy'),
 ('39000000-0000-4000-8000-000000000013','hoc-vien-13@example.test','Tạ Đình Phong'),
 ('39000000-0000-4000-8000-000000000014','hoc-vien-14@example.test','Mai Phương Thảo'),
 ('39000000-0000-4000-8000-000000000015','hoc-vien-15@example.test','Cao Xuân Trường'),
 ('39000000-0000-4000-8000-000000000016','hoc-vien-16@example.test','Đinh Thị Hồng Nhung'),
 ('39000000-0000-4000-8000-000000000017','hoc-vien-17@example.test','Phùng Anh Tuấn'),
 ('39000000-0000-4000-8000-000000000018','hoc-vien-18@example.test','Hồ Bảo Châu'),
 ('39000000-0000-4000-8000-000000000019','hoc-vien-19@example.test','La Quốc Việt'),
 ('39000000-0000-4000-8000-000000000020','hoc-vien-20@example.test','Nguyễn Hoàng Thiên Ân'),
 ('39000000-0000-4000-8000-000000000021','hoc-vien-21@example.test','Kiều Diễm My'),
 ('39000000-0000-4000-8000-000000000022','hoc-vien-22@example.test','Tôn Nữ Quỳnh Như'),
 ('39000000-0000-4000-8000-000000000023','hoc-vien-23@example.test','Võ Thành Đạt'),
 ('39000000-0000-4000-8000-000000000024','hoc-vien-24@example.test','Nguyễn Phan Ngọc Trâm Anh Thư');
insert into memberships(user_id,role) select id,'learner' from users where id::text like '39000000-%';
insert into enrollments(id,class_id,user_id) select ('3a'||substr(id::text,3))::uuid,'37000000-0000-4000-8000-000000000002',id from users where id::text like '39000000-%';
insert into sessions(token_hash,user_id,expires_at) values (sha256('e2e-hoc-vien-1'),'39000000-0000-4000-8000-000000000001',now()+interval '30 days');
insert into attendance(session_id,enrollment_id,present,recorded_by)
 select s.id,e.id,not (e.id='3a000000-0000-4000-8000-000000000001' and s.id='38000000-0000-4000-8000-000000000022'),'30000000-0000-4000-8000-000000000002' from class_sessions s join enrollments e on e.class_id=s.class_id where s.class_id='37000000-0000-4000-8000-000000000002';
-- 18 người đủ, 4 người thiếu (chuyên cần, bài thi, thực hành, bài học), 2 người không đạt bài thi.
insert into evidence(enrollment_id,criterion_id,status,detail,recorded_by)
 select e.id,c.id,
  (case when n=1 and c.position=2 or n=2 and c.position=4 or n=3 and c.position=3 or n=4 and c.position=1 then 'missing'
        when n in (5,6) and c.position=4 then 'failed' else 'met' end)::evidence_status,
  case c.kind when 'attendance' then jsonb_build_object('present',case when n=1 then 2 else 3 end,'total',3)
   when 'lessons' then jsonb_build_object('done',case when n=4 then 0 else 1 end,'total',1)
   when 'exam' then case when n=2 then '{}'::jsonb else jsonb_build_object('score',case when n in (5,6) then 50 else 70+(n%4)*10 end,'maxScore',100) end
   else '{}'::jsonb end,
  case when c.kind in ('practical','manual') then '30000000-0000-4000-8000-000000000002'::uuid end
 from (select id,right(id::text,2)::int n from enrollments where class_id='37000000-0000-4000-8000-000000000002') e
 cross join criteria c where c.version_id='32000000-0000-4000-8000-000000000001'
  and not (n=3 and c.position=3);
insert into enrollments(id,class_id,user_id) values ('3b000000-0000-4000-8000-000000000001','37000000-0000-4000-8000-000000000003','39000000-0000-4000-8000-000000000001');
commit;
