---
name: lms-scorm
description: Nhập, chạy, lưu và xuất gói SCORM 1.2 an toàn cho LMS. Dùng khi sửa scorm/.
---
# SCORM 1.2

**Nhập gói (`scorm/package`, Rust)**
- Hàm nhận luồng dữ liệu và giới hạn, trả danh sách tệp đã kiểm và trang chạy. Không tự ghi kho, không gọi mạng.
- Kiểm trước khi giải nén mỗi mục, và đếm byte thật khi giải nén, không tin số ghi trong zip.
- Giới hạn và danh sách từ chối: `docs/SECURITY.md`, mục SCORM.
- Trang chạy lấy từ `item` đầu tiên có `identifierref`, trỏ tới `resource` có `href`. Sau khi giải mã phần trăm, đường dẫn phải là tệp có trong gói.
- Bản đầu chỉ nhận gói một SCO. Gói nhiều SCO: từ chối và nói rõ lý do.

**Trình chạy (`scorm/player`, TypeScript)**
- Dùng lớp SCORM 1.2 và phần giao tiếp khác khung của scorm-again. Đọc README bản đang cài trong `node_modules/scorm-again`, không đoán tên hàm.
- Truyền origin cụ thể từ `contentOrigin()`, mặc định của thư viện là `*`.
- `sequence` lấy từ máy chủ rồi tăng dần. Gom các lần lưu, tối đa một lần mỗi 5 giây; `LMSFinish` lưu ngay; rời trang dùng `fetch` với `keepalive`.
- Trình duyệt giới hạn khoảng 64 KB cho `keepalive`, nên không để dồn dữ liệu đến lúc rời trang.
- Máy chủ trả `accepted: false`: báo bài đang mở ở nơi khác, không ghi đè.

**Xuất gói (GĐ3)**: tạo từ khối JSON, mỗi bài một SCO, mã hóa mọi chữ khi đưa vào HTML. Gói xuất ra phải nhập lại được bằng chính bộ nhập.

**Test**: viết ca cho từng loại gói bị từ chối và một gói hợp lệ, tạo zip ngay trong test. Không chạy.

**Xong khi** `cargo check -p lms-scorm --all-targets` và `npm run typecheck` đều sạch.
