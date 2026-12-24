# TODO chạy đêm

Chỉ trưởng nhóm sửa file này. Trạng thái: chờ | đang làm | xong | hỏng.

| Gói | Việc | Agent | Chờ gói | Trạng thái | Ghi chú |
|---|---|---|---|---|---|
| 0.1 | Rà contracts thi, SCORM | main | | xong | Thêm 401/403/422, `package_rejected`, tên miền nội dung |
| 0.2 | Bắt đầu, lấy, nộp, chấm; nộp khi hết giờ | api-rust | 0.1 | xong | |
| 0.3 | Nhập gói, trình chạy, khôi phục | scorm | 0.1 | xong | |
| 0.4 | Nối API scorm, dữ liệu mẫu, e2e, tải | main | 0.2, 0.3 | xong | |
| 0.5 | Rà bảo mật | main | 0.4 | xong | Nâng 5 thư viện có lỗ hổng, xem SECURITY-REVIEW.md |
| 1.0 | Ba hướng thiết kế, chọn, DIRECTION.md | ui-designer | | xong | Tạm chọn A. Hiện trường theo ủy quyền, chờ người dùng xem lại |
| 1.1 | API tài khoản, lớp, bằng chứng, chứng chỉ | main | GĐ0 | xong | Thêm lớp tự học, chấm tự luận |
| 1.2 | Đăng nhập, hai lớp, vai trò, nhật ký | api-rust | 1.1 | xong | |
| 1.3 | Khung ứng dụng, component chung | web-ui | 1.0, 1.1 | xong | |
| 1.4 | Lớp, điểm danh, bằng chứng, công bố, chứng chỉ | api-rust | 1.2 | xong | |
| 1.5 | Màn hình Lớp học, Làm bài thi | web-ui | 1.3 | xong | |
| 1.8 | Máy chủ danh mục, đăng ký giữ chỗ | api-rust | 1.4 | xong | |
| 1.9 | Trang công khai và quản lý danh mục, đăng ký | main | 1.8 | xong | Dựng lại trang chủ quanh việc tìm khóa |
| 1.6 | Ghép, dữ liệu mẫu, e2e | main | 1.4, 1.5 | xong | |
| 1.7 | Rà phân quyền, chấm điểm | main | 1.6 | xong | |
| 2.1 | API đơn, chỗ, lời mời, báo cáo | main | GĐ1 | xong | Mã dự phòng hai lớp và quản lý phiên dời về sau, theo yêu cầu làm bảo mật cuối |
| 2.2 | Cấp chỗ, Excel, thay người, báo cáo | api-rust | 2.1 | xong | |
| 2.3 | Màn hình Đơn đào tạo | web-ui | 2.1 | xong | Đợt hợp đồng sau: tài chính xem mọi lớp trong listClasses |
| 2.6 | Sửa và hủy lớp, rút, chuyển lớp, hồ sơ, xuất Excel (máy chủ) | api-rust | 2.2 | xong | |
| 2.7 | Màn hình của 2.6 và doanh nghiệp | web-ui | 2.3 | xong | Đợt hợp đồng sau: versionId trong ClassSummary, `q` cho xuất học viên |
| 2.4 | Ghép, đơn 200 chỗ, e2e | main | 2.2, 2.3 | xong | |
| 2.5 | Rà cách ly dữ liệu | main | 2.4 | xong | |
| 3.1 | Mô hình 6 khối và luồng duyệt | main | gói trước | xong | Chữ trong bài là cây JSON, không nhận HTML. Người gửi không tự duyệt, trừ quản trị |
| 3.2 | Lưu nháp, duyệt, xuất bản | api-rust | gói trước | xong | |
| 3.3 | Trình soạn bài | web-ui | gói trước | xong | Tự lưu, dán từ Word, tải tệp, báo xung đột. Đã bấm thử trên API thật |
| 3.4 | Xuất gói SCORM 1.2 | scorm | gói trước | xong | Đã nối vào máy chủ |
| 3.7 | Kho tệp, học bài tự soạn, câu hỏi, bài thi, điều kiện (máy chủ) | api-rust | 3.2 | xong | |
| 3.8 | Màn hình của 3.7, duyệt, so hai bản | web-ui | 3.3 | xong | Đã bấm cả luồng trên API thật. Sửa khi nhận: lưu đề không nuốt phần sửa giữa chừng, giữ tiêu điểm bàn phím |
| 3.5 | Ghép và kịch bản kiểm thử | main | gói trước | xong | |
| 3.6 | Rà HTML và tệp do người dùng đưa lên | main | gói trước | xong | Xem docs/SECURITY-REVIEW.md |
| 5.1 | Hợp đồng video, lộ trình, bài nộp, ghi chú, khảo sát, tái chứng nhận | main | gói trước | xong | 59 thao tác. Chưa đưa vào: đọc PDF ngay trong bài, thẻ ghi nhớ, bản tiếng Anh của khóa, chấm đôi, mẫu chứng chỉ riêng |
| 5.2 | Lộ trình, tiên quyết, tái chứng nhận, hồ sơ học tập, danh sách chờ | api-rust | gói trước | xong | |
| 5.3 | Trình học, trình phát video, ghi chú, trang tự học | web-ui | gói trước | xong | |
| 5.4 | Video, phụ đề, bài nộp, chấm chéo, phúc khảo, ngân hàng câu hỏi | api-rust | gói trước | xong | |
| 5.5 | Nộp bài, chấm, phúc khảo, khảo sát, ngân hàng câu hỏi | web-ui | gói trước | xong | |
| 5.6 | Ghép, dữ liệu mẫu, kịch bản kiểm thử | main | gói trước | xong | |
| 5.7 | Rà tệp tải lên, link video, quyền chấm | main | gói trước | xong | |
| 6.1 | Hợp đồng sổ điểm, huy hiệu, bảng xếp hạng, hội thoại, kiểm duyệt | main | gói trước | chờ | |
| 6.2 | Sổ điểm, cấp độ, huy hiệu, chuỗi ngày, bảng xếp hạng, thử thách | api-rust | gói trước | chờ | |
| 6.3 | Hồ sơ, huy hiệu, bảng xếp hạng, thử thách, quyền ẩn tên | web-ui | gói trước | chờ | |
| 6.4 | Hỏi đáp, bình luận, đánh giá, bài viết, bộ sưu tập, tìm kiếm, kiểm duyệt | api-rust | gói trước | chờ | |
| 6.5 | Hỏi đáp trong bài, đánh giá, bài viết, tìm kiếm, kiểm duyệt | web-ui | gói trước | chờ | |
| 6.6 | Ghép, dữ liệu mẫu, kịch bản kiểm thử | main | gói trước | chờ | |
| 6.7 | Rà gian lận điểm, lộ tên, nội dung người dùng nhập | main | gói trước | chờ | |
| 7.1 | Hợp đồng thông báo, phiếu hỗ trợ, quyền riêng tư | main | gói trước | chờ | |
| 7.2 | Bộ máy thông báo, lịch gửi, gộp thư, phiếu hỗ trợ, xuất và xóa dữ liệu | api-rust | gói trước | chờ | |
| 7.3 | Chuông thông báo, tùy chọn, hỗ trợ, trang trạng thái, PWA | web-ui | gói trước | chờ | |
| 7.4 | Ghép, dữ liệu mẫu, kịch bản kiểm thử | main | gói trước | chờ | |
| 7.5 | Rà dữ liệu cá nhân và thời hạn lưu | main | gói trước | chờ | |
| 8.1 | Hợp đồng phòng ban, giao khóa, năng lực, tuân thủ, báo cáo | main | gói trước | chờ | |
| 8.2 | Phòng ban, giao khóa theo luật, hạn, duyệt học, tuân thủ | api-rust | gói trước | chờ | |
| 8.3 | Bảng tuân thủ, đội của tôi, giao khóa, hội nhập | web-ui | gói trước | chờ | |
| 8.4 | Năng lực, kế hoạch cá nhân, xác nhận quy trình, báo cáo, đổi quà | api-rust | gói trước | chờ | |
| 8.5 | Bảng năng lực, kế hoạch, báo cáo, đổi quà | web-ui | gói trước | chờ | |
| 8.6 | Ghép, dữ liệu mẫu, kịch bản kiểm thử | main | gói trước | chờ | |
| 8.7 | Rà quyền quản lý theo phòng ban | main | gói trước | chờ | |
| 4.1 | API thanh toán, đối soát, hoàn tiền | main | gói trước | chờ | |
| 4.2 | Trang khóa học công khai và đặt chỗ | web-ui | gói trước | chờ | |
| 4.3 | Cổng thanh toán và hóa đơn điện tử | api-rust | gói trước | chờ | |
| 4.4 | Ghép, hạ tầng, sao lưu và khôi phục | main | gói trước | chờ | |
| 4.5 | Rà toàn bộ và nhận báo cáo bảo mật độc lập | main | gói trước | chờ | |
| 9.1 | Hợp đồng SSO, API công khai, webhook | main | gói trước | chờ | |
| 9.2 | SSO, đồng bộ nhân sự, API, webhook, họp trực tuyến | api-rust | gói trước | chờ | |
| 9.3 | Cấu hình kết nối, trang riêng doanh nghiệp | web-ui | gói trước | chờ | |
| 9.4 | Ghép, kịch bản kiểm thử | main | gói trước | chờ | |
| 9.5 | Rà khóa API, chữ ký webhook, tên miền riêng | main | gói trước | chờ | |

## Môi trường đêm nay
Mất ngữ cảnh: `set -a; . ./.env; set +a` (không commit), rồi `node scripts/phase.mjs status`.
Postgres riêng cổng 55432, không đụng Postgres sẵn có ở cổng 5432. Đường dẫn công cụ (k6, `npm.exe` đệm, dữ liệu Postgres) nằm trong `.env`.
Agent dự án không nạp được vì phiên mở ở thư mục cha: dùng `general-purpose`, bắt đọc `.claude/agents/<tên>.md` và skill tương ứng.
Hook `gate.mjs` vì thế cũng không tự chạy: trưởng nhóm tự giữ luật.

## Người dùng đổi chỉ đạo lúc 23:28 ngày 24/12
- Được push dần lên https://github.com/mrchaosdev/LMS. Vẫn cấm deploy, mua dịch vụ, dữ liệu thật.
- Dùng GSAP và thư viện UI tốt. Trưởng nhóm có toàn quyền quyết định.
- Chạy tới khi hết token; hạn mức làm mới khoảng 02:00 và 07:00.

## Người dùng đổi chỉ đạo rạng sáng 25/12
- Repo giữ công khai. Toàn quyền, gồm mở rộng `scripts/packages.json`, `tests/acceptance.json`, skill, luật. Chỉ thêm, không nới tiêu chí cũ.
- Làm đủ mọi hạng mục, gồm bảng xếp hạng và cộng đồng; thay cho lệnh "không làm GĐ3, GĐ4".
- Giao diện và tương tác phải tốt, không chấp nhận kiểu AI làm sẵn. Cổng bắt buộc: skill `lms-ux`.
- Cần hồ sơ mang lên sở: `docs/HO-SO-BAO-CAO-SO.md`.

## Kết quả kiểm thử
| Giai đoạn | Kết quả | Ghi chú |
|---|---|---|
| GĐ0 | 5/5 ĐẠT, 1 lần sửa | Tải 1.000 người: 33.001 yêu cầu, 0 lỗi, 0 đáp án mất, p95 4,64 ms. Đo trên máy phát triển |
| GĐ1 | 7/7 ĐẠT, 3 lần sửa | Lớp 24 người, danh mục, trợ năng, bài học |
| GĐ2 | 7/7 ĐẠT, 1 lần sửa | 71 test máy chủ, nhập Excel 200 người, chạy lại 18 test web |
| GĐ3 | 8/8 ĐẠT, 1 lần sửa | 87 test máy chủ, soạn và duyệt, học bài tự soạn, xuất gói SCORM nhập lại, chạy lại 20 test web |
| GĐ5 | 8/8 ĐẠT, 1 lần sửa | Video xem tiếp đúng giây, nộp bài tới phúc khảo, chạy lại 23 test web cũ. Lỗi thật bắt được: ghi chú mất giây video |

## Quyết định tự đưa ra
- `git init` nhánh main, vì yêu cầu commit mà thư mục chưa là repo.
- `scripts/phase.mjs` gọi `npm` không qua shell nên hỏng trên Windows. Không sửa script; dùng `npm.exe` đệm ngoài dự án, gọi đúng npm thật.
- iframe SCORM cần `allow-same-origin` vì bài học tìm API ở khung cha; chỉ bật khi origin nội dung khác origin ứng dụng.
- Thư viện web cho GĐ1: `@base-ui/react` (hộp thoại, menu, không kèm giao diện), `lucide-react`, `@tanstack/react-query`, `react-router`, `gsap` + `@gsap/react`. GSAP dùng nhiều ở trang công khai, tiết chế ở trang làm việc, tắt khi `prefers-reduced-motion`.
- Commit và push theo từng gói khi biên dịch sạch, không chờ hết giai đoạn. Commit chốt giai đoạn vẫn chỉ khi mọi mục ĐẠT.
- Lộ trình trọn bộ theo yêu cầu người dùng: `docs/LO-TRINH.md`. Lớp tự học và chấm tự luận được đưa vào hợp đồng GĐ1.
- Test GĐ0 lượt 1: 4/5 đạt. `0-scorm-resume` hỏng vì `psql` trên Windows đọc tệp theo WIN1252, chưa chạy tới phần SCORM. Sửa ở môi trường test, không đổi tiêu chí.
- Trang chủ đổi từ xem sang chơi được: bảy trạm, mỗi trạm chọn đâu là bằng chứng. Lịch lọc được, giá mũ bấm được, menu điện thoại làm lại.
- 00:30 ngày 25/12: mở lại hợp đồng GĐ1 giữa bước code theo yêu cầu người dùng. Mọi danh sách phân trang có tổng số, tìm không dấu, lọc. `admin` là super admin: xem và làm được ở mọi lớp, thêm tổng quan, khóa tài khoản, tra chứng chỉ, việc nền hỏng. Công bố nhận đúng danh sách người thay cho số lượng. SCORM khai 409.
- Còn nợ: cách ghi hoàn thành bài học không phải SCORM (GĐ3).
- Migration GĐ2 đổi số thành 0004.
- Hợp đồng GĐ6 phải thêm: công bố kết quả "chưa đạt" (hiện người trượt bị giữ lại, không có quyết định cuối), `courseId` trong ghi chú để lọc theo khóa, 200 cho addToWaitlist khi đã chờ, chấm lại được câu bỏ trống khi phúc khảo.
- Điểm do người chấm vẫn giấu tới khi công bố (luật GĐ1, có test giữ). Web nói rõ "Đã chấm, điểm hiện khi lớp công bố" thay vì hiện 0 điểm.
- Hợp đồng GĐ6 thêm nữa: buổi vắng trong `MyEnrollmentDetail`, để nút xin học bù chỉ hiện ở buổi vắng. Thanh điều hướng quản trị đã 13 mục, phải gom nhóm trước khi thêm.
- Gói 6.1 xong: 83 thao tác mới, migration 0008. Trang cá nhân ở `/me/public-profile` vì `/me/profile` đã là sửa họ tên. Trang riêng tư mặc định; bảng toàn hệ thống mặc định hiện biệt danh, không hiện tên thật.
- Chuỗi ngày có 2 ngày nghỉ tự giữ mỗi tháng; đội trong thử thách tính điểm trung bình mỗi người; không có API cộng điểm bằng tay, kể cả quản trị.
- "Chưa đạt" chỉ công bố khi lớp đã kết thúc và người đó hết đường: không còn bài chờ chấm, không còn yêu cầu mở.
