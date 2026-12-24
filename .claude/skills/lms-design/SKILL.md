---
name: lms-design
description: Tạo ba hướng thiết kế thật sự khác nhau cho platform LMS, cho người dùng chọn, rồi chốt thành token và mẫu màn hình. Dùng ở gói 1.0, trước khi viết giao diện, hoặc khi người dùng chê giao diện xấu.
---
# Thiết kế platform

Không viết code trong `web/` khi chưa có `design/DIRECTION.md` ghi "Đã duyệt". Người dùng đã từ chối kiểu "bảng quản trị trắng, chữ đen, một màu xanh". Không quay lại kiểu đó.

## Nguồn dùng
1. `design-taste-frontend` (taste-skill): đọc `SKILL.md`, `subskills/workspace`, `subskills/operations`. Không đọc cả thư mục `references`, nó gần 700 KB.
2. `frontend-design`: dùng để tự phê bình trước khi dựng.
Thiếu skill nào thì báo người dùng lệnh cài trong README, rồi làm tiếp bằng skill này.

Luôn đè lên hai skill đó:
- Font phải đủ dấu tiếng Việt. Font kèm taste-skill thiếu dấu, không dùng.
- Trang quản trị ưu tiên đọc nhanh và thao tác, không phải trình diễn.
- Không bịa số học viên, đánh giá, khách hàng. Không vẽ lại logo TÜV NORD.

## Bước 1: Dựng ba hướng
Mỗi hướng là hai file HTML tĩnh trong `design/<a|b|c>/`: `home.html` (trang bán khóa học) và `class.html` (lớp học của điều phối viên). Cùng một nội dung ở cả ba, để người dùng so thiết kế chứ không so chữ.

Ba hướng phải khác nhau ở **ít nhất bốn** trục: bố cục, font, màu chủ đạo, kiểu hình minh họa, mật độ, hình khối. Đổi màu của cùng một bố cục không tính là hướng mới.

| Hướng gợi ý | Bố cục | Hình ảnh | Font đã kiểm dấu | Màu |
|---|---|---|---|---|
| A. Hiện trường | Khung mở đầu lớn, cảnh nhà máy chạy hết bề ngang | Minh họa phẳng: bồn, băng chuyền, đánh giá viên | Lexend | Xanh đậm, cam an toàn |
| B. Biển báo | Lưới lớn, chữ rất to, lịch khai giảng là nhân vật chính | Mỗi khóa là một biển báo hình học | Barlow | Vàng, đen, trắng |
| C. Tạp chí kỹ thuật | Bìa khóa học lớn nhỏ xen kẽ, nhiều khoảng thở | Họa tiết sinh từ chủ đề: vòng dung sai, đường đồng mức, lưới khóa | Manrope | Mỗi lĩnh vực một màu, nền sáng lạnh |

Được thay hướng nếu có ý tốt hơn, nhưng phải ghi lý do một dòng.

Nội dung bắt buộc của `home.html`: mở đầu, tìm khóa theo lĩnh vực, lịch khai giảng, dành cho doanh nghiệp, xác minh chứng chỉ, chân trang.
Nội dung bắt buộc của `class.html`: tên lớp, tiến độ, danh sách học viên, ai còn thiếu gì, chi tiết bằng chứng, nút công bố.

## Bước 2: Tự loại trước khi đưa xem
Chụp mỗi file một lần ở 1440px và một lần ở 390px. Nhìn ảnh và trả lời:
1. Che tên đi, có nhận ra đây là nơi học về đánh giá và tiêu chuẩn không?
2. Có một thứ đáng nhớ không? Là thứ gì?
3. Ba hướng đặt cạnh nhau có bị giống nhau không?
4. Có trông như mẫu có sẵn không: dãy thẻ bằng nhau, thẻ số liệu trên đầu, gradient tím, biểu tượng trong ô bo góc?
5. `class.html` có đẹp ngang `home.html` không, hay chỉ là một cái bảng trần?
6. Chữ có bị mất dấu, tràn, quá nhỏ (dưới 14px) không?

Câu nào không đạt thì sửa. Tối đa hai vòng cho mỗi hướng, rồi đưa người dùng xem.

## Bước 3: Người dùng chọn
Đưa ba hướng kèm ảnh, mỗi hướng hai dòng: điểm mạnh, cái giá phải trả. Dừng và chờ. Không tự chọn thay. Người dùng được ghép, ví dụ "bố cục A, màu C", khi đó dựng lại một bản ghép rồi hỏi lại.

## Bước 4: Chốt
Viết `design/DIRECTION.md`:
- Dòng đầu: `Đã duyệt: <hướng>, <ngày>, theo lời người dùng: "<nguyên văn>"`.
- Token: đủ các tên đang có trong `web/src/styles/tokens.css`, cộng màu riêng của hướng. Chữ đạt tương phản 4,5.
- Font và gói `@fontsource`, thang cỡ chữ, khoảng cách, bo góc.
- Cách vẽ minh họa: nét, khối, màu, những thứ không vẽ.
- Bốn mẫu màn hình: trang công khai, danh sách và chi tiết, soạn thảo, làm bài thi. Mỗi mẫu một sơ đồ chữ và một câu về điểm nổi bật.
- Ba điều cấm riêng của hướng này.

Sau đó `web-ui` chỉ cần đọc DIRECTION.md, không nạp lại skill này.
