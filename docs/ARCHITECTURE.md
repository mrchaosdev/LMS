# Kiến trúc

```
Trình duyệt ── app.<miền> ───────> lms-api (2 bản chạy) ──> PostgreSQL (chính + dự phòng)
     │                                   │
     │                                   └──> Kho S3: tài liệu, video, gói SCORM
     └─ iframe ─ content.<miền khác>          CDN phát video, link có hạn
```

## Quyết định
| Chọn | Vì sao | Khi nào xem lại |
|---|---|---|
| Một ứng dụng chia crate, không microservice | Ít người vận hành, một transaction cho cấp chỗ và nộp bài | Có đội riêng cho từng phần |
| PostgreSQL giữ cả phiên và hàng đợi, chưa dùng Redis | Bớt một hệ thống phải trực | Tra phiên chiếm hơn 20% tải database |
| Luật sống còn đặt bằng ràng buộc và trigger | Lỗi code không phá được dữ liệu | Không đổi |
| Bài giảng là JSON theo khối | SCORM chỉ là định dạng nhập và xuất | Không đổi |
| SCORM 1.2 qua scorm-again | Tự viết runtime tốn công và dễ sai | Khách bắt buộc SCORM 2004 |
| Cookie phiên, không JWT | Thu hồi được ngay | Có ứng dụng di động riêng |

## Các luồng khó
### Làm bài thi
1. Bắt đầu: chụp câu hỏi vào `attempt_questions`, đặt `deadline_at`.
2. Lưu mỗi 20 giây hoặc khi đổi câu, kèm `revision` tăng dần. Bản cũ trả `accepted: false`.
3. Nộp: `select ... for update` lượt thi, chấm bằng `domain`, ghi điểm, tất cả trong một transaction. Gọi lại trả kết quả cũ.
4. Hết giờ: tác vụ nền nộp các lượt quá hạn. Trigger đã chặn lưu sau hạn 5 giây.

### SCORM 1.2
1. Nhập: đọc zip theo luồng, kiểm theo SECURITY.md, đưa lên kho dưới tiền tố ngẫu nhiên.
2. Chạy: trang LMS giữ API của scorm-again, gói chạy trong iframe khác miền, hai bên nói chuyện qua một origin cố định.
3. Lưu: kèm `sequence` tăng dần. Mở lại thì khôi phục `lesson_location` và `suspend_data`.
4. Điểm của gói là `practice_score`, không bao giờ thành bằng chứng thi.

### Cấp chỗ
Khóa đơn, chọn chỗ trống bằng `for update skip locked`, ghi người nhận và thư mời vào `jobs` trong cùng transaction. Thay người chỉ khi chưa bắt đầu học.

### Công bố và chứng chỉ
Tính lại điều kiện từ `evidence_current` ngay trong transaction công bố, không tin danh sách trình duyệt gửi. Database từ chối chứng chỉ khi chưa có quyết định đạt.

### Thanh toán
Kiểm chữ ký, ghi `payments` (duy nhất theo nhà cung cấp và mã giao dịch), khớp số tiền với đơn, rồi mới mở khóa học. Thông báo lặp lại không có tác dụng.

## Mục tiêu tải
1.000 người lưu mỗi 20 giây = 50 lượt ghi/giây. Nộp trong 10 giây = 100 lượt/giây.

## Vai trò
| Vai | Xem | Làm |
|---|---|---|
| Học viên | Của mình | Học, thi |
| Giảng viên | Lớp được phân | Điểm danh, ghi bằng chứng, chấm tự luận |
| Điều phối viên | Lớp được phân | Công bố, miễn điều kiện có lý do |
| Chủ khóa học | Khóa của mình | Soạn, duyệt, xuất bản |
| Đại diện doanh nghiệp | Nhân viên của mình | Cấp chỗ, xem kết quả đã công bố |
| Tài chính | Đơn và thanh toán | Đối soát, hoàn tiền |
| Quản trị | Tài khoản, nhật ký | Phân quyền. Không sửa điểm |

Người ghi kết quả thực hành không tự công bố kết quả đó.
