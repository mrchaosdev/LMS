---
name: lms-ux
description: Cổng chất lượng giao diện và tương tác. Bắt buộc trước khi báo xong bất kỳ màn hình nào trong web/, và khi rà màn hình của người khác. Chống giao diện kiểu AI làm sẵn.
---
# Cổng chất lượng giao diện

Biên dịch sạch không chứng minh được gì về giao diện. Màn hình chỉ xong khi đã **mở, bấm, nhìn, sửa**.

## 1. Trước khi vẽ
Trả lời bằng một câu: người dùng vừa làm gì, đang lo điều gì, và phải làm được gì trong 10 giây đầu?
Tìm một thứ thật trong nghề (phiếu, mũ, kính lúp, bảng kẹp, biên bản) có thể mang thông tin đó. Không tìm được thì dùng chữ, không dùng hình trang trí.

## 2. Tương tác tối thiểu
| Khi người dùng | Màn hình phải |
|---|---|
| Bấm | Phản hồi trong 100 ms, ngay tại chỗ bấm |
| Lưu | Hiện kết quả trước, hoàn lại nếu máy chủ từ chối, nói vì sao |
| Làm nhầm | Hoàn tác được. Chỉ hỏi lại khi thật sự không quay lui được |
| Lọc, chọn, sang trang | Giữ trên URL. Nút Quay lại và gửi link đều đúng |
| Làm việc lặp | Có phím tắt và chọn nhiều |
| Xong một việc | Thấy việc kế tiếp, không phải trang trống |
| Rời đi giữa chừng | Quay lại đúng chỗ |
| Sai | Lỗi nằm cạnh ô sai, giữ nguyên chữ đã gõ, chỉ cách sửa |

## 3. Dấu hiệu kiểu làm sẵn, thấy là sửa
- Dãy ba thẻ giống nhau, biểu tượng trong ô bo góc, số to kèm nhãn nhỏ.
- Mọi khối đều có viền, bo góc, bóng và cách nhau bằng nhau.
- Chữ đúng với mọi sản phẩm: "Quản lý hiệu quả", "Trải nghiệm liền mạch", "Chào mừng trở lại".
- Bảng trần không nói chỗ nào cần xử lý. Biểu đồ cho một con số.
- Màn hình trống chỉ ghi "Không có dữ liệu".
- Hoạt ảnh chạy khi không ai làm gì. Mọi thứ cùng trượt lên khi cuộn.

Phép thử: thay tên TÜV NORD bằng tên công ty khác. Màn hình vẫn hợp thì nó chưa thuộc về dự án này.

## 4. Bấm thử, bắt buộc
Dùng Playwright với dữ liệu thật hoặc dữ liệu giả đủ xấu: tên 40 ký tự, 0 dòng, 200 dòng, máy chủ lỗi, mất mạng.
1. Đi hết việc chính bằng chuột, rồi chỉ bằng bàn phím.
2. Chụp ở 360x740, 768x1024, 1280x800, 1536x864. Đo `scrollWidth - innerWidth` phải bằng 0.
3. Làm trang dài ra rồi ngắn lại (lọc, mở, đóng) và nhìn lại phần bên dưới. Hoạt cảnh cuộn hay hỏng ở đây.
4. Mở từng ảnh ra nhìn. Tìm: chữ đè hình, dòng vỡ, lề lệch, chỗ trống vô nghĩa, hai nút cùng tranh chú ý.
5. Sửa rồi chụp lại. Lần đầu không thấy gì để sửa nghĩa là chưa nhìn kỹ.

## 5. Báo cáo
Ghi: đã đi luồng nào, cỡ màn hình nào, thấy lỗi gì và đã sửa gì. Thiếu mục này thì gói chưa xong.
