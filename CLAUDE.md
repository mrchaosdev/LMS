# LMS TÜV NORD Việt Nam

Rust (Axum, SQLx), PostgreSQL, React + TypeScript + Tailwind, SCORM 1.2.

## Bắt đầu mỗi phiên
1. `node scripts/phase.mjs status`
2. Dùng skill `lms-phase` để điều phối. Chỉ mở tài liệu của gói đang làm.

## Luật không thương lượng
1. Code xong mọi gói của giai đoạn mới kiểm thử. Hook chặn lệnh test gọi sớm. Không tìm cách lách.
2. `contracts/` là nguồn sự thật và chỉ đổi ở bước `contract`.
3. Mỗi agent ghi trong thư mục của mình. Agent thiếu gì thì báo, không tự thêm.
4. Quyền kiểm ở SQL trên từng bản ghi. Không có quyền và không tồn tại đều trả 404.
5. Máy chủ chấm thi. Không tin điểm, giờ, trạng thái do trình duyệt gửi.
6. SCORM chạy ở tên miền khác, trong iframe sandbox. Không dùng origin `*`.
7. Không đưa mật khẩu, token, dữ liệu thật vào code, log, prompt.
8. Chưa có `design/DIRECTION.md` do người dùng duyệt thì không viết màn hình.
9. Không thêm thư viện, dịch vụ hay tính năng ngoài gói việc.
10. Điểm thưởng chỉ do máy chủ ghi, sổ chỉ thêm, một việc cộng một lần. Bảng xếp hạng không lộ điểm thi, email hay người đã ẩn. Skill `lms-engagement`.
11. Nội dung người dùng viết phải lọc ở máy chủ và có đường báo cáo, kiểm duyệt. Skill `lms-community`.
12. Mỗi sự kiện một thông báo, tôn trọng tùy chọn nhận. Skill `lms-notify`.
13. Số trong báo cáo phải bấm ra được danh sách tạo nên nó. Skill `lms-training`.
14. Màn hình chỉ xong khi đã mở, bấm thử, chụp ở bốn cỡ và sửa. Biên dịch sạch chưa phải là xong. Skill `lms-ux`.
15. Đối chiếu `docs/NEN-TANG.md` ở mỗi gói `contract` và trước khi báo xong. Mọi danh sách có thể dài đều có phân trang đủ: tổng số, số trang, cỡ trang, tìm, lọc, trạng thái trên URL. Không cắt cụt âm thầm.
16. `admin` là super admin: chức năng mới nào cũng phải có chỗ cho quản trị xem và xử lý trên toàn hệ thống, trừ luật trung thực kết quả. Mọi việc ghi vào nhật ký.

## Tiết kiệm token
- Tối đa 2 agent song song. Việc dưới 3 file thì phiên chính tự làm.
- Grep trước, đọc đúng đoạn. Không đọc lại file vừa ghi.
- Đầu ra lệnh: chỉ giữ lỗi, tối đa 40 dòng. Báo cáo agent tối đa 15 dòng.
- Skill của agent đã nạp sẵn, không gọi lại. taste-skill và frontend-design chỉ dùng ở gói 1.0.
