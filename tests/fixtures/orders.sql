-- Dữ liệu mẫu GĐ2, không có người thật. Chạy sau catalog.sql.
-- Đơn 1: 200 chỗ còn trống, cho bài test nhập Excel. Đơn 2: đang dở, để xem thử. Đơn 3: của doanh nghiệp khác.
\set ON_ERROR_STOP on
begin;
insert into organizations(id,name,tax_code) values
 ('40000000-0000-4000-8000-000000000001','Công ty Thép Mẫu Hải Phòng','0000000001'),
 ('40000000-0000-4000-8000-000000000002','Công ty Thực phẩm Mẫu Bình Dương','0000000002');
insert into users(id,email,full_name) values
 ('41000000-0000-4000-8000-000000000001','nhan-su@thep.example.test','Đỗ Hồng Nhung'),
 ('41000000-0000-4000-8000-000000000002','nhan-su@thucpham.example.test','Vũ Đức Long'),
 ('41000000-0000-4000-8000-000000000003','tai-chinh@example.test','Bùi Thanh Mai');
insert into memberships(user_id,organization_id,role) values
 ('41000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','employer'),
 ('41000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','employer'),
 ('41000000-0000-4000-8000-000000000003',null,'finance');
insert into sessions(token_hash,user_id,mfa_at,expires_at) values
 (sha256('e2e-doanh-nghiep-a'),'41000000-0000-4000-8000-000000000001',null,now()+interval '30 days'),
 (sha256('e2e-doanh-nghiep-b'),'41000000-0000-4000-8000-000000000002',null,now()+interval '30 days'),
 (sha256('e2e-tai-chinh'),'41000000-0000-4000-8000-000000000003',now(),now()+interval '30 days');
insert into classes(id,version_id,code,title,capacity,starts_on,ends_on,kind,access_days) values
 ('42000000-0000-4000-8000-000000000001','32000000-0000-4000-8000-000000000022','DN-THEP-45001','An toàn ISO 45001 cho khối nhà máy',260,current_date-5,current_date+180,'self_paced',60),
 ('42000000-0000-4000-8000-000000000002','32000000-0000-4000-8000-000000000022','DN-TP-45001','An toàn ISO 45001 cho xưởng chế biến',40,current_date-5,current_date+180,'self_paced',60);
insert into class_staff(class_id,user_id,role) values
 ('42000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','coordinator'),
 ('42000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001','coordinator');
insert into orders(id,number,organization_id,buyer_id,class_id,seats_total,unit_price_vnd,status,expires_on) values
 ('43000000-0000-4000-8000-000000000001','DT-MAU-0001','40000000-0000-4000-8000-000000000001','41000000-0000-4000-8000-000000000001','42000000-0000-4000-8000-000000000001',200,720000,'paid',current_date+180),
 ('43000000-0000-4000-8000-000000000002','DT-MAU-0002','40000000-0000-4000-8000-000000000001','41000000-0000-4000-8000-000000000001','42000000-0000-4000-8000-000000000001',30,900000,'confirmed',current_date+90),
 ('43000000-0000-4000-8000-000000000003','DT-MAU-0003','40000000-0000-4000-8000-000000000002','41000000-0000-4000-8000-000000000002','42000000-0000-4000-8000-000000000002',12,900000,'paid',current_date+180);
-- Đơn 2: 6 người đang học, 4 người chưa trả lời thư mời, 20 chỗ trống.
insert into users(id,email,full_name)
 select ('44000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid, 'cong-nhan-'||i||'@thep.example.test', n
 from unnest(array['Phạm Văn Hùng','Lê Thị Ngọc Anh','Trịnh Công Thành','Nguyễn Thị Lan','Hoàng Minh Đức','Đặng Quang Huy']) with ordinality t(n,i);
insert into memberships(user_id,role) select id,'learner' from users where id::text like '44000000%';
insert into enrollments(id,class_id,user_id,organization_id)
 select ('45000000-0000-4000-8000-'||right(id::text,12))::uuid,'42000000-0000-4000-8000-000000000001',id,'40000000-0000-4000-8000-000000000001' from users where id::text like '44000000%';
update seats s set state='learning', assignee_email=u.email, assignee_name=u.full_name, enrollment_id=e.id
 from enrollments e join users u on u.id=e.user_id
 where s.order_id='43000000-0000-4000-8000-000000000002' and e.id::text like '45000000%' and s.position=right(e.id::text,12)::int;
update seats set state='invited', assignee_email='moi-'||position||'@thep.example.test', assignee_name=(array['Ngô Thị Thu','Bùi Văn Sơn','Lý Hải Yến','Mai Xuân Trường'])[position-6]
 where order_id='43000000-0000-4000-8000-000000000002' and position between 7 and 10;
insert into invitations(token_hash,seat_id,expires_at)
 select sha256(convert_to('moi-mau-'||position,'UTF8')), id, now()+case when position=10 then -interval '1 day' else interval '14 days' end
 from seats where state='invited' and order_id='43000000-0000-4000-8000-000000000002';
commit;
