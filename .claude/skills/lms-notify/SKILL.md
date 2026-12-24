---
name: lms-notify
description: Luật thông báo trong app, thư, lịch nhắc, gộp thư và tùy chọn nhận. Dùng khi một sự kiện cần báo cho ai đó.
---
# Thông báo

- Nơi phát sinh chỉ ghi một sự kiện trong cùng giao dịch. Tác vụ nền mới tạo và gửi thông báo.
- Mỗi (sự kiện, người nhận, kênh) duy nhất. Tác vụ chạy lại không gửi hai lần.
- Kiểm lại điều kiện ngay trước khi gửi: đã xong khóa, đã đăng ký lại, lớp đã hủy thì bỏ.
- Thư bắt buộc (mật khẩu, bảo mật, đổi lịch, kết quả) không tắt được và ghi rõ lý do. Thư còn lại có link tắt một lần bấm.
- Không gửi từ 21:00 đến 07:00 giờ Việt Nam, trừ thư bắt buộc. Nhắc cùng loại cách nhau ít nhất 24 giờ.
- Nhiều việc nhỏ thì gộp một thư mỗi ngày.
- Lỗi thì gửi lại giãn dần, tối đa 5 lần, sau đó hiện cho quản trị.
- Nội dung thư không có điểm thi, đáp án hay dữ liệu nhạy cảm; chỉ có link vào app. Tiêu đề nói rõ việc cần làm.
- Mẫu thư có tiếng Việt và tiếng Anh. Thiếu biến thì chặn, không gửi thư có chỗ trống.
