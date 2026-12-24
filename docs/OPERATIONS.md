# Vận hành

| Môi trường | Dữ liệu | Hạ tầng |
|---|---|---|
| dev | Giả | Docker trên máy |
| staging | Giả, giống cấu hình thật | 1 máy ứng dụng, 1 database |
| production | Thật | 2 máy ứng dụng, database chính và dự phòng |

## Bắt buộc trước khi có học viên thật
- Sao lưu database liên tục (WAL) sang nơi khác, mất tối đa 15 phút dữ liệu.
- Diễn tập khôi phục bằng `ops/restore-drill.sh` mỗi quý, ghi thời gian thực tế.
- Database không mở ra Internet.
- Cảnh báo: lỗi trên 1%, chậm trên 1 giây, ổ đĩa trên 80%, việc nền trễ hơn 5 phút, sao lưu thất bại.
- Có người trực và số điện thoại cho mỗi kỳ thi trên 100 người.

## Phát hành
1. Migration chỉ thêm, chạy trước, tương thích bản code cũ.
2. Đổi từng máy ứng dụng, kiểm `/api/health`.
3. Không phát hành khi có kỳ thi đang mở.
4. Lùi bằng bản code trước. Không lùi migration.

## Kỳ thi đông
Một ngày trước: chạy lại bài tải trên staging. Hai giờ trước: khóa phát hành, kiểm sao lưu. Trong giờ thi: theo dõi số lượt lưu lỗi. Sau thi: đối chiếu số lượt bắt đầu và số lượt nộp.
