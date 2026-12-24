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

## GĐ1, gói 1.7
| Mục | Kết quả | Chỗ kiểm |
|---|---|---|
| Quyền trên lớp, ghi danh, chấm, chứng chỉ | Đạt. Lọc trong SQL theo người gọi; không có quyền trả 404 | `server/crates/store/src/staff.rs:25` |
| Quản trị xem hết nhưng không tự làm cho mình | Đạt. Không tự ghi bằng chứng, miễn, chấm, công bố cho ghi danh của mình | `server/crates/store/src/staff.rs:47`, `server/crates/store/src/marking.rs:21`, `server/crates/store/src/release.rs:23` |
| Mật khẩu Argon2id, email có và không có đều qua băm | Đạt | `server/crates/api/src/account.rs:54` |
| Phiên: 12 giờ, database chỉ giữ SHA-256, đổi token sau mã 6 số | Đạt | `server/crates/store/src/session.rs:7`, `server/crates/store/src/mfa.rs:87` |
| Hai lớp bắt buộc cho quản trị, điều phối, tài chính; mã dùng một lần | Đạt | `server/crates/store/src/session.rs:24`, `server/crates/store/src/mfa.rs:48` |
| Khóa tài khoản, đổi vai, đặt mật khẩu đều xóa phiên; luôn còn một quản trị | Đạt | `server/crates/store/src/admin.rs:122`, `server/crates/store/src/password.rs:75` |
| Giới hạn tần suất đăng nhập, mã 6 số, quên mật khẩu, đăng ký, tra chứng chỉ | Đạt. Đăng ký trước đây chỉ giới hạn theo IP; đã thêm theo email nhận thư | `server/crates/api/src/limit.rs:27`, `server/crates/api/src/registration.rs:26` |
| Đăng ký công khai không ghi thẳng vào lớp | Đạt. Nhân viên ghi danh qua cùng đường kiểm quyền và sĩ số | `server/crates/store/src/registration.rs:248` |
| Mã tham chiếu đăng ký không đoán được, gửi lại không tạo bản thứ hai | Đạt | `server/crates/api/src/registration.rs:45` |
| Ghi danh và công bố không chen nhau | Đạt. Khóa lớp rồi khóa ghi danh; danh sách người đủ điều kiện phải khớp | `server/crates/store/src/release.rs:65` |
| Học viên không thấy điểm người chấm trước khi công bố | Đạt | `server/crates/store/src/evidence.rs:201` |
| Tra chứng chỉ không lộ email, điểm | Đạt | `server/crates/store/src/certificate.rs:9` |
| Việc nền hỏng không lộ nội dung thư, token | Đạt. Chỉ tra ra người nhận | `server/crates/store/src/console.rs:97` |

Rủi ro chấp nhận ở GĐ1:
- **Xác thực hai lớp đang tắt mặc định** theo yêu cầu của người dùng (25/12/2026), làm bảo mật sau khi xong chức năng. Phải đặt `LMS_REQUIRE_MFA=1` trước khi chạy thật.
- Link bài SCORM đã ký còn chạy tối đa 4 giờ sau khi tài khoản bị khóa. Kết quả gửi về thì bị chặn ngay.
- Sau proxy phải bật `trust_proxy`, nếu không mọi khách dùng chung một hạn mức theo IP.
- Chủ khóa và giảng viên chưa bắt buộc hai lớp.
- Người chấm bài thi cũng có thể là người công bố, khi người đó là quản trị. Nhật ký ghi cả hai việc.
