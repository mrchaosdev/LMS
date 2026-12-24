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

## GĐ2, gói 2.5
Rà bằng đọc mã. Test cách ly nằm ở `server/crates/api/tests/tenant.rs`, kết quả chạy xem `reports/GD2/`.

| Mục | Kết quả | Chỗ kiểm |
|---|---|---|
| Doanh nghiệp chỉ thấy đơn, chỗ, báo cáo, tổ chức của mình | Đạt. Lọc trong SQL trên từng bản ghi, sai thì 404 | `server/crates/store/src/macros.rs:130` |
| Đại diện không tạo, sửa đơn hay tự thêm đại diện | Đạt. Tài chính quản đơn, chỉ quản trị đặt đại diện | `server/crates/store/src/organization.rs:23` |
| Hai người giành chỗ cuối | Đạt. Khóa đơn rồi chỗ, gán tất cả hoặc không ai | `server/crates/store/src/seat.rs:120` |
| Gửi trùng | Đạt. `Idempotency-Key` kèm băm nội dung, khác nội dung trả 409 | `server/crates/store/src/idempotency.rs:16` |
| Thư mời | Đạt. Token 32 byte ngẫu nhiên, database giữ băm, một lần, 14 ngày, thay người hay hủy đơn thì hết hiệu lực | `server/crates/store/src/invitation.rs:51` |
| Nhận thư không đổi được mật khẩu tài khoản đã có | Đạt | `server/crates/store/src/invitation.rs:136` |
| File Excel tải lên | Đạt. 5 MB, 5.000 dòng, giải nén tối đa 50 MB, không tạo cả vùng ô, panic chỉ thành lỗi file | `server/crates/api/src/import.rs:34` |
| File Excel xuất ra không chạy công thức | Đạt. Mọi ô ghi dạng chuỗi | `server/crates/api/src/export.rs:12` |
| Báo cáo cho doanh nghiệp không có kết quả chưa công bố | Đạt. Chỉ lấy từ `decisions` | `server/crates/store/src/order.rs:362` |
| Đổi mật khẩu, đổi email đóng phiên khác và mã đặt lại | Đạt | `server/crates/store/src/profile.rs:17`, `server/crates/store/src/profile.rs:73` |
| Rút, chuyển lớp | Đạt. Không tự làm cho mình, lượt thi đi theo người nên không được thêm lượt | `server/crates/store/src/transfer.rs:13` |

Rủi ro chấp nhận ở GĐ2:
- Thư mời giới hạn 600 lượt nhận mỗi 15 phút mỗi IP, vì cả công ty thường nhận cùng lúc qua một mạng.
- Người đang giữ chỗ mời mà được ghi danh tay thì tạm tính hai lần trong sĩ số, tới khi nhận hoặc thu chỗ. Lệch về phía an toàn, không vượt sĩ số.
- Người của doanh nghiệp chuyển lớp mà lớp mới bị hủy thì chỗ quay về lớp cũ, có thể vượt sĩ số nếu lớp cũ đã đầy.
- Doanh nghiệp thấy đạt hay không đạt của từng người mình cử. Điều khoản với người học cần nói rõ, chờ pháp chế.

## GĐ3, gói 3.6
Rà bằng đọc mã. Kết quả chạy test xem `reports/GD3/`.

| Mục | Kết quả | Chỗ kiểm |
|---|---|---|
| Ai đọc, ai sửa bản nội dung | Đạt. Chủ khóa và quản trị; người duyệt chỉ đọc khi bản đang chờ duyệt. Sai thì 404 | `server/crates/store/src/authoring.rs:28` |
| Người gửi không tự duyệt | Đạt. Trừ quản trị, nhật ký ghi `selfApproved` | `server/crates/store/src/review.rs:166` |
| Bản chờ duyệt, đã xuất bản không sửa được | Đạt. Chặn ở máy chủ và ở trigger database | `server/crates/store/src/authoring.rs:63`, `server/migrations/0006_authoring.sql` |
| Chữ trong bài | Đạt. Chỉ nhận cây JSON với nút, dấu, thuộc tính có tên trong danh sách; không nhận HTML | `server/crates/domain/src/richdoc.rs:35` |
| Liên kết trong bài | Đạt. Chỉ https và mailto, kiểm lúc lưu và lần nữa lúc xuất gói | `server/crates/domain/src/richdoc.rs:88`, `scorm/package/src/export.rs:270` |
| Tệp tải lên | Đạt. Kiểm quyền trước khi đọc thân, loại theo chữ ký tệp, có trần dung lượng, không nhận SVG và HTML | `server/crates/api/src/asset.rs:74` |
| Trả tệp ra trình duyệt | Đạt. Tên miền nội dung riêng, `nosniff`, CSP `sandbox`, tài liệu luôn tải về | `server/crates/api/src/content.rs:61` |
| Liên kết tệp | Đạt. Ký HMAC, hạn 4 giờ, chữ ký của tệp không mở được gói SCORM và ngược lại | `server/crates/api/src/content.rs:53` |
| Bài chỉ gắn được tệp của chính khóa đó | Đạt. Kiểm ở máy chủ và trigger | `server/crates/store/src/lesson.rs:164` |
| Đáp án không lộ khi học | Đạt. Bỏ đáp án, giải thích, phản hồi trước khi gửi; khối đọc không được thì bỏ hẳn | `server/crates/domain/src/play.rs:10` |
| Chấm và hoàn thành bài | Đạt. Máy chủ tự kiểm từng câu, không nhận trạng thái từ trình duyệt | `server/crates/store/src/learning.rs:156` |
| Hiện bài trên trình duyệt | Đạt. Dựng bằng React, không chèn HTML, liên kết lạ chỉ còn chữ | `web/src/shared/lesson/RichText.tsx:4` |
| Gói SCORM xuất ra | Đạt. Mọi chữ được mã hóa, đuôi tệp theo loại thật, chỉ chủ khóa và quản trị tải, 30 lần mỗi 15 phút | `scorm/package/src/export.rs`, `server/crates/api/src/package.rs:27` |

Đã sửa khi rà: gói xuất ghi tệp phụ đề thành `.bin` nên video mất phụ đề ở hệ thống khác. Có test giữ.

Rủi ro chấp nhận ở GĐ3:
- Gói SCORM xuất ra chứa đáp án câu hỏi trong bài, vì chuẩn SCORM chấm ở trình duyệt. Bài thi tính điểm không nằm trong gói.
- Liên kết tệp đã ký dùng được tới 4 giờ kể cả khi học viên vừa bị rút khỏi lớp.
- Chưa có trần dung lượng kho cho mỗi khóa. Chỉ chủ khóa và quản trị tải lên được. Cần theo dõi đĩa khi vận hành.
- Tệp PDF và văn phòng không quét virus.

## GĐ5, gói 5.7
Rà bằng đọc mã. Kết quả chạy test xem `reports/GD5/`.

| Mục | Kết quả | Chỗ kiểm |
|---|---|---|
| Phần trăm xem video | Đạt. Máy chủ gộp đoạn, giới hạn theo giờ của mình; gửi dồn hay gửi song song không được thêm | `server/crates/store/src/video.rs:73` |
| Ghi chú riêng | Đạt. Lọc theo chủ, kể cả quản trị cũng không đọc | `server/crates/store/src/note.rs` |
| Bài nộp của ai | Đạt. Học viên chỉ thấy bài mình, giảng viên chỉ thấy lớp mình, sai thì 404. Đã nộp thì khóa ở máy chủ và trigger | `server/crates/store/src/submission.rs:91` |
| Tệp nộp | Đạt. Kiểm quyền trước khi nhận, loại theo chữ ký tệp, 20 tệp và 1 GB mỗi lần nộp | `server/crates/api/src/assignment.rs:219` |
| Nhận xét chéo không lộ tên | Đạt. Tên tệp do máy chủ đặt, đường ký riêng, không đổi được sang đường có tên | `server/crates/api/src/content.rs:63` |
| Không ai chấm, phúc khảo hay tự duyệt cho mình | Đạt. Chặn trong SQL và ở trigger LM021 | `server/crates/store/src/request_review.rs:9` |
| Người đã chấm không xử lý phúc khảo bài đó | Đạt | như trên |
| Đổi điểm đã chốt | Đạt. Chỉ qua yêu cầu đã chấp nhận, có dòng `grade_changes`, sau công bố không được giảm | `server/crates/store/src/decide.rs:178` |
| Hai người cùng xử lý một yêu cầu | Đạt. Khóa ghi danh rồi yêu cầu, người sau nhận 409 | `server/crates/store/src/decide.rs:38` |
| Khảo sát ẩn danh | Đạt. Câu trả lời không trỏ tới người, dưới 5 người không hiện kết quả, không ghi nhật ký giờ trả lời | `server/crates/store/src/survey.rs:50` |
| Hiện bài nộp, lời phê, yêu cầu trên trình duyệt | Đạt. Dựng bằng React, không chèn HTML | `web/src/features/assignments/SubmissionView.tsx` |

Đã sửa khi rà: một lần nộp từng nhận được tới 10 GB, nay trần tổng 1 GB.

Rủi ro chấp nhận ở GĐ5:
- Nội dung bài và thông tin ẩn trong tệp Word, PDF vẫn có thể có tên người nộp. Trang nộp bài có nhắc.
- Người xem hai cửa sổ hoặc để video chạy không nhìn vẫn được tính là đã xem.
- Tệp nộp chưa quét virus. Tài liệu luôn tải về, không mở trong trang.
- Lớp quá ít người thì khảo sát vẫn có thể đoán được người viết qua nội dung nhận xét.
