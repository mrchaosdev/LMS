---
name: lms-rust
description: Quy tắc viết backend Rust cho LMS gồm phân lớp, SQL, transaction, lỗi và test. Dùng khi sửa server/.
---
# Backend Rust

Mẫu chuẩn: lưu đáp án, ở `api/src/exam.rs` và `store/src/exam.rs`. Làm theo kiểu đó.

**Phân lớp**
- `domain`: hàm thuần, nhận thời gian qua tham số.
- `store`: SQL và transaction. Hàm đọc hoặc ghi dữ liệu cá nhân có tham số `user_id` và lọc trong SQL.
- `api`: đọc đầu vào, kiểm giới hạn, gọi `store`, đổi thành JSON. Không SQL.
- `integrations`: gọi ra ngoài. Có thời gian chờ. Không gọi mạng khi đang giữ transaction; ghi vào `jobs`.

**Ghi dữ liệu**
- Đọc rồi ghi thì khóa: `for update`. Lấy việc hoặc chỗ trống thì `for update skip locked`.
- Khóa theo thứ tự cố định: đơn, chỗ, ghi danh, lượt thi.
- Ghi `audit_log` cùng transaction với công bố, sửa quyền, thu hồi chứng chỉ, hoàn tiền.
- Tiền là `i64` VND. Điểm là số nguyên. Không dùng số thực.

**Lỗi**
- Mã lỗi lấy từ `Problem` trong api.yaml. Mã `LMxxx` của trigger đổi ở `StoreError::from`.
- Lỗi database chỉ vào log, không ra ngoài. Log không có dữ liệu cá nhân.

**Test**: viết trong `api/tests/<nghiệp vụ>.rs`, chạy qua HTTP với database thật. Mỗi API có ít nhất: thành công, người khác gọi (404), gửi trùng, dữ liệu sai. Không chạy.

**Xong khi** `cargo check --workspace --all-targets` không lỗi, không cảnh báo, và `node scripts/check-structure.mjs` đạt.
