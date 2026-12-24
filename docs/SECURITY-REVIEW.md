# Kết quả rà bảo mật

Trả lời từng mục của `SECURITY.md`. Rà bằng cách đọc code; kết quả chạy test nằm ở `docs/TODO.md` và `reports/`.

## GĐ0, gói 0.5
| Mục | Kết quả | Chỗ kiểm |
|---|---|---|
| Truy vấn lọc theo người gọi trong SQL | Đạt cho thi và SCORM | `server/crates/store/src/attempt.rs:43`, `server/crates/store/src/grading.rs:34`, `server/crates/store/src/scorm.rs:38` |
| Doanh nghiệp chỉ thấy người của mình | Chưa làm, GĐ2 | |
| Argon2id, xác thực hai lớp | Chưa làm, gói 1.2 | |
| Cookie `__Host-lms`, chỉ giữ SHA-256 | Đọc: đạt. Cấp phiên: chưa làm, gói 1.2 | `server/crates/api/src/auth.rs:25` |
| Lệnh ghi kiểm `Origin` | Đạt | `server/crates/api/src/origin.rs:10` |
| Giới hạn tần suất | Chưa làm, gói 1.2 | |
| Không trả `answer_key` | Đạt. Lọc thêm lời giải trong đề và phương án | `server/crates/api/src/attempt.rs:113` |
| Máy chủ quyết định giờ, điểm, số lượt | Đạt | `server/crates/store/src/attempt.rs:39`, `server/crates/store/src/grading.rs:92` |
| Danh sách từ chối của gói SCORM | Đạt, đủ mục | `scorm/package/src/inspect.rs:12`, `scorm/package/src/paths.rs:10` |
| XML không DTD, không thực thể ngoài | Đạt | `scorm/package/src/manifest.rs:170` |
| Tên miền nội dung riêng, không cookie, link 4 giờ | Đạt | `server/crates/api/src/content.rs:41` |
| iframe sandbox | Đạt. Có `allow-same-origin` vì bài học phải tìm được API ở khung cha; trình chạy từ chối nếu hai origin trùng | `scorm/player/src/index.ts:92` |
| `postMessage` kiểm origin và source | Đạt cả hai phía | `scorm/player/src/index.ts:69`, `scorm/player/src/frame.ts:28` |
| Tệp Excel | Chưa làm, gói 2.2 | |
| Log không có dữ liệu cá nhân | Đạt: chỉ ghi mã lượt thi và lỗi database | `server/crates/api/src/problem.rs:31`, `server/crates/api/src/background.rs:18` |
| Thời hạn lưu dữ liệu, sao lưu mã hóa | Chưa làm, chờ pháp chế và GĐ4 | |

`cargo audit` và `npm audit`: không còn lỗi, sau khi nâng `zip`, `quick-xml`, `hmac`, `sha2`, `tower-http`.

Rủi ro chấp nhận ở GĐ0:
- Mọi gói SCORM dùng chung một tên miền nội dung, nên gói này đọc được `localStorage` của gói kia. Chỉ chủ khóa học nội bộ được nhập gói.
- Trạng thái hoàn thành SCORM do trình duyệt gửi. Vì vậy chỉ tính là đã học, không bao giờ thành điểm thi.
- Ngắt kết nối giữa lúc giải nén có thể để lại thư mục không ai trỏ tới trong kho tệp.
