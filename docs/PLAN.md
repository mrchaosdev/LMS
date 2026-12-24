# Kế hoạch xây platform

Danh sách gói và thứ tự nằm trong `scripts/packages.json`. File này ghi chi tiết để giao việc.

## GĐ0: Chứng minh rủi ro kỹ thuật
| Gói | Ai | Nội dung | Xong khi |
|---|---|---|---|
| 0.1 | main | Rà `contracts/`, chỉnh nếu thiếu | API và lược đồ khớp nhau |
| 0.2 | api-rust | Bắt đầu, lấy, nộp, chấm; tác vụ nộp khi hết giờ; `api/tests/exam.rs`. Lưu đáp án đã có mẫu | Đủ API nhóm exams và attempts |
| 0.3 | scorm | Kiểm và nhập gói; trình chạy; lưu và khôi phục trạng thái | Đủ hàm cho 3 API scorm |
| 0.4 | main | Nối API scorm vào `api`, dữ liệu mẫu 1.000 người, `tests/e2e/scorm.spec.ts`, `tests/load/exam.js`, gói SCORM mẫu | Mọi mục GD0 trong acceptance có file |
| 0.5 | main | Rà SECURITY.md phần bài thi và SCORM | Không còn mục hở |

0.2 và 0.3 chạy song song.

## GĐ1: Chạy trọn một lớp
| Gói | Ai | Nội dung |
|---|---|---|
| 1.0 | ui-designer | Ba hướng thiết kế khác hẳn nhau, mỗi hướng có trang bán khóa học và trang lớp học. **Bạn chọn một**, rồi chốt thành token và mẫu màn hình |
| 1.1 | main | API tài khoản, lớp, điểm danh, bằng chứng, công bố, chứng chỉ |
| 1.2 | api-rust | Đăng nhập, xác thực hai lớp, vai trò, nhật ký |
| 1.3 | web-ui | Đưa token, font, minh họa của hướng đã chọn vào `web/`; định tuyến, khung trang, đăng nhập, DataTable, SaveState, hộp thoại dùng chung |
| 1.4 | api-rust | Lớp, điểm danh, bằng chứng, công bố, chứng chỉ QR, trang xác minh |
| 1.5 | web-ui | Màn hình Lớp học và Thi theo hướng đã chọn, nối API |
| 1.6 | main | Ghép, dữ liệu mẫu lớp 24 người, test đầu cuối |
| 1.7 | main | Rà phân quyền và chấm điểm |

1.0 có thể làm ngay, không cần chờ GĐ0. 1.2 song song 1.3, rồi 1.4 song song 1.5.

## GĐ2: Doanh nghiệp
| Gói | Ai | Nội dung |
|---|---|---|
| 2.1 | main | API đơn, chỗ, lời mời, báo cáo |
| 2.2 | api-rust | Cấp chỗ, đọc Excel, thay người, xuất báo cáo |
| 2.3 | web-ui | Màn hình Đơn đào tạo, xem trước file |
| 2.4 | main | Ghép, đơn mẫu 200 chỗ, test đầu cuối |
| 2.5 | main | Rà cách ly dữ liệu |

## GĐ3: Soạn bài giảng
| Gói | Ai | Nội dung |
|---|---|---|
| 3.1 | main | Cấu trúc 6 khối, luồng nháp, duyệt, xuất bản |
| 3.2 | api-rust | Lưu nháp theo `row_version`, duyệt, xuất bản, tệp đính kèm |
| 3.3 | web-ui | Trình soạn |
| 3.4 | scorm | Xuất gói SCORM 1.2 |
| 3.5 | main | Ghép, test đầu cuối |
| 3.6 | main | Rà nội dung do người dùng nhập |

Trong lúc chờ, giảng viên soạn bằng eXeLearning rồi nhập gói SCORM.

## GĐ4: Mở bán
| Gói | Ai | Nội dung |
|---|---|---|
| 4.1 | main | API thanh toán theo nhà cung cấp đã ký |
| 4.2 | web-ui | Trang khóa học, đặt chỗ, chuyển khoản |
| 4.3 | api-rust | Cổng thanh toán, đối soát, hoàn tiền, hóa đơn |
| 4.4 | main | Hạ tầng, sao lưu, `ops/restore-drill.sh` |
| 4.5 | main | Rà toàn bộ, nhận báo cáo bảo mật độc lập |

## GĐ5 đến GĐ9
Thứ tự làm: 3, 5, 6, 7, 8, 4, 9. Phạm vi từng gói là các mã điểm chạm có số giai đoạn tương ứng trong `docs/LO-TRINH.md`; gói contract của giai đoạn phải liệt kê đủ các mã đó.

## Chưa làm
App riêng, SCORM 2004, AI, giám sát thi, microservice.

## Cần người quyết
| Câu hỏi | Tạm dùng | Cần trước |
|---|---|---|
| TÜV NORD có cho tự xây không, quy định IT của tập đoàn? | Chỉ dữ liệu giả | GĐ1 |
| Ai bảo trì code Rust? | Người khởi xướng | GĐ1 |
| Màu, logo, mẫu chứng chỉ, tiêu chí hoàn thành? | Màu tạm, không logo, mẫu ghi "Mẫu" | GĐ1 |
| Pháp chế duyệt xử lý dữ liệu cá nhân? | Không dùng dữ liệu thật | Lớp thật đầu tiên |
| Cổng thanh toán, hóa đơn điện tử? | Chuyển khoản, xác nhận tay | GĐ4 |
