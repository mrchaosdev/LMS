---
name: lms-ui
description: Luật giao diện LMS gồm token, bố cục, trạng thái, câu chữ và tiếp cận. Dùng khi thêm hoặc sửa bất kỳ thứ gì trong web/.
---
# Giao diện

Đọc `design/DIRECTION.md` trước, rồi mở file HTML của hướng đã chọn trong `design/`. Màn hình thật phải đẹp ngang file đó. Chưa có DIRECTION.md thì dừng và báo. Luật chung ở `docs/UI-RULES.md`, chỉ đọc mục cần.

**Trước khi code, viết 4 dòng**
1. Người dùng mở màn hình này để làm việc gì?
2. Bằng chứng nào cần nằm cạnh kết luận?
3. Hành động chính duy nhất, và hậu quả phải nêu trước.
4. Trường hợp xấu: trống, lỗi, tên rất dài, mất mạng, hai người cùng sửa.

**Khi code**
- Chỉ dùng lớp có trong `tokens.css`. Thiếu token thì báo phiên chính.
- Dùng lại `shared/ui`. Component thứ hai có cùng nhu cầu mới đưa vào `shared`.
- Chữ nằm trong `shared/i18n/vi.ts` và `en.ts`. Thiếu một bên là lỗi biên dịch.
- Trang công khai có minh họa theo DIRECTION.md, vẽ bằng SVG trong `shared/ui/art`. Màn hình trống cũng có hình nhỏ và việc làm tiếp.
- Không giao một cái bảng trần: có tiến độ, nhấn chỗ cần xử lý, phân cấp rõ.
- Máy tính: bảng và khung chi tiết. Điện thoại: danh sách, chi tiết ngay dưới mục chọn.
- Thẻ thật, bàn phím dùng được, trả tiêu điểm khi đóng.
- Lỗi mạng giữ nguyên dữ liệu đã nhập. Chặn gửi đôi.

**Tự hỏi trước khi báo xong**
- Bỏ được thứ gì mà vẫn hiểu không? Bỏ.
- Có dãy thẻ giống nhau, hai nút chính, hay số trang trí không? Sửa.
- Che màu đi thì trạng thái còn hiểu được không?
- Đọc riêng chữ trên nút có biết chuyện gì sẽ xảy ra không?

**Xong khi** `npm run typecheck` và `node scripts/check-ui.mjs` đều đạt. Không chạy test, không tự chụp màn hình.
