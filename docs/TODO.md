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
| 1.1 | API tài khoản, lớp, bằng chứng, chứng chỉ | main | GĐ0 | đang làm | Thêm lớp tự học, chấm tự luận |
| 1.2 | Đăng nhập, hai lớp, vai trò, nhật ký | api-rust | 1.1 | chờ | |
| 1.3 | Khung ứng dụng, component chung | web-ui | 1.0, 1.1 | chờ | |
| 1.4 | Lớp, điểm danh, bằng chứng, công bố, chứng chỉ | api-rust | 1.2 | chờ | |
| 1.5 | Màn hình Lớp học, Làm bài thi | web-ui | 1.3 | chờ | |
| 1.6 | Ghép, dữ liệu mẫu, e2e | main | 1.4, 1.5 | chờ | |
| 1.7 | Rà phân quyền, chấm điểm | main | 1.6 | chờ | |
| 2.1 | API đơn, chỗ, lời mời, báo cáo | main | GĐ1 | chờ | |
| 2.2 | Cấp chỗ, Excel, thay người, báo cáo | api-rust | 2.1 | chờ | |
| 2.3 | Màn hình Đơn đào tạo | web-ui | 2.1 | chờ | |
| 2.4 | Ghép, đơn 200 chỗ, e2e | main | 2.2, 2.3 | chờ | |
| 2.5 | Rà cách ly dữ liệu | main | 2.4 | chờ | |

## Môi trường đêm nay
Mất ngữ cảnh: `set -a; . ./.env; set +a` (không commit), rồi `node scripts/phase.mjs status`.
Postgres riêng cổng 55432, không đụng Postgres sẵn có ở cổng 5432. Đường dẫn công cụ (k6, `npm.exe` đệm, dữ liệu Postgres) nằm trong `.env`.
Agent dự án không nạp được vì phiên mở ở thư mục cha: dùng `general-purpose`, bắt đọc `.claude/agents/<tên>.md` và skill tương ứng.
Hook `gate.mjs` vì thế cũng không tự chạy: trưởng nhóm tự giữ luật.

## Người dùng đổi chỉ đạo lúc 23:28 ngày 24/12
- Được push dần lên https://github.com/mrchaosdev/LMS. Vẫn cấm deploy, mua dịch vụ, dữ liệu thật.
- Dùng GSAP và thư viện UI tốt. Trưởng nhóm có toàn quyền quyết định.
- Chạy tới khi hết token; hạn mức làm mới khoảng 02:00 và 07:00.

## Kết quả kiểm thử
| Giai đoạn | Kết quả | Ghi chú |
|---|---|---|
| GĐ0 | 5/5 ĐẠT, 1 lần sửa | Tải 1.000 người: 33.001 yêu cầu, 0 lỗi, 0 đáp án mất, p95 4,64 ms. Đo trên máy phát triển |

## Quyết định tự đưa ra
- `git init` nhánh main, vì yêu cầu commit mà thư mục chưa là repo.
- `scripts/phase.mjs` gọi `npm` không qua shell nên hỏng trên Windows. Không sửa script; dùng `npm.exe` đệm ngoài dự án, gọi đúng npm thật.
- iframe SCORM cần `allow-same-origin` vì bài học tìm API ở khung cha; chỉ bật khi origin nội dung khác origin ứng dụng.
- Thư viện web cho GĐ1: `@base-ui/react` (hộp thoại, menu, không kèm giao diện), `lucide-react`, `@tanstack/react-table`, `@tanstack/react-query`, `react-router`, `gsap` + `@gsap/react`. GSAP dùng nhiều ở trang công khai, tiết chế ở trang làm việc, tắt khi `prefers-reduced-motion`.
- Commit và push theo từng gói khi biên dịch sạch, không chờ hết giai đoạn. Commit chốt giai đoạn vẫn chỉ khi mọi mục ĐẠT.
- Lộ trình trọn bộ theo yêu cầu người dùng: `docs/LO-TRINH.md`. Lớp tự học và chấm tự luận được đưa vào hợp đồng GĐ1.
- Test GĐ0 lượt 1: 4/5 đạt. `0-scorm-resume` hỏng vì `psql` trên Windows đọc tệp theo WIN1252, chưa chạy tới phần SCORM. Sửa ở môi trường test, không đổi tiêu chí.
