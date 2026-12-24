---
name: lms-phase
description: Điều phối một giai đoạn LMS, chia gói cho agent, chuyển bước và gọi kiểm thử sau khi code xong. Dùng khi người dùng bảo làm GĐ0 đến GĐ4 hoặc hỏi tiến độ.
---
# Điều phối giai đoạn

Chỉ phiên chính dùng skill này. Trạng thái nằm trong `scripts/phase.mjs`, không nhớ bằng đầu.

1. `node scripts/phase.mjs status`. Đọc đúng mục giai đoạn trong `docs/PLAN.md`.
2. **contract:** dùng skill `lms-contracts`. Riêng gói 1.0: giao `ui-designer` dựng ba hướng, gửi người dùng xem, **dừng chờ chọn**, rồi giao lại để viết DIRECTION.md. Xong thì `done <gói>` rồi `next`.
3. **code:** giao gói theo mẫu dưới. Tối đa 2 agent song song, chỉ khi PLAN ghi song song được. Nhận báo cáo, xem `git diff --stat`, đọc phần rủi ro, rồi `done <gói>`. Gói của phiên chính làm sau cùng.
4. `next`. Script tự kiểm cấu trúc, giao diện, biên dịch. Lỗi ở thư mục nào thì trả agent đó sửa.
5. **review:** tự rà `docs/SECURITY.md`, ghi file và dòng. Không giao agent rẻ hơn. `done`, `next`.
6. **test:** gọi `verifier` đúng một lần.
7. Hỏng: `fix`, giao đúng mục hỏng kèm đường dẫn log, `next`, gọi `verifier` lần cuối.
8. **blocked:** dừng, báo người dùng mục hỏng, nguyên nhân, lựa chọn. Chỉ `unblock` khi người dùng đồng ý.
9. **done:** báo kết quả và dừng. Chỉ `advance` khi người dùng bảo làm tiếp.

Mẫu giao việc:
```
Gói <mã>: <nội dung trong PLAN>.
Đọc: <file hợp đồng và mục cần thiết>.
Ghi trong: <thư mục>.
Xong khi: <điều kiện>. Viết test nhưng không chạy.
```

Không commit, push hoặc triển khai khi người dùng chưa bảo.
