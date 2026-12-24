# Luật giao diện

File này là luật chung về cách dùng. **Phong cách, màu, font, minh họa** do người dùng chọn ở gói 1.0 và ghi trong `design/DIRECTION.md`. Hai file khác nhau thì theo DIRECTION.md, trừ mục 5, 8 và 10.

## 1. Ý tưởng
Trang công khai phải khiến người ta muốn học. Trang làm việc phải giúp xong việc nhanh. Cả hai cùng một phong cách.

Khách hàng là người làm đánh giá, họ hỏi "Bằng chứng đâu?". Phần đáng nhớ nhất là **bảng bằng chứng**: mỗi học viên một dòng, mỗi điều kiện một cột, bấm vào ô là thấy ai ghi, lúc nào.

## 2. Sáu nguyên tắc
1. **Trang làm việc mở vào đúng việc.** Không có trang chào hay dãy thẻ số liệu trước công việc.
2. **Bằng chứng cạnh kết luận.** Kết luận nào cũng bấm được để xem lý do.
3. **Nêu hậu quả trước khi làm.** Hộp thoại công bố liệt kê ai bị giữ lại và vì sao.
4. **Số phải cộng đúng.** Bộ lọc và tổng luôn khớp nhau.
5. **Không mất công người dùng.** Lỗi thì giữ bản nháp, nêu cách sửa.
6. **Một chỗ nổi bật mỗi màn hình.** Chỉ một nút chính.

## 3. Token
Tên giữ nguyên, giá trị lấy từ DIRECTION.md.

Định nghĩa trong `web/src/styles/tokens.css`. Bảng màu, bóng, cỡ chữ mặc định của Tailwind đã bị xóa, nên `bg-purple-500` hay `shadow-lg` không có tác dụng.

| Nhóm | Dùng |
|---|---|
| Nền | `paper` chính, `surface` đầu bảng, `selected` mục đang chọn |
| Chữ | `ink` chính, `muted` phụ |
| Hành động | `brand`, trỏ chuột `brand-strong` |
| Trạng thái | `ok` đạt, `wait` còn thiếu, `bad` không đạt. Luôn kèm chữ |
| Viền | `line` phân cách, `control` ô nhập |
| Cỡ chữ | `table` 14, `body` 16, `lesson` 18, `section` 20, `page` 28 |
| Bo góc | `field` 4, `dialog` 8, bảng 0 |
| Bóng | Chỉ `float` cho hộp thoại và menu |
| Khoảng cách | 4, 8, 12, 16, 24, 32, 48 |

- Giá trị hiện tại (Archivo, xanh) chỉ là chỗ giữ tạm, gói 1.3 thay theo DIRECTION.md. Đổi font phải kiểm lại các chữ như Ễ, Ậ, Ữ.
- `brand` là màu tạm. Khi có mã chính thức, sửa một dòng rồi chạy `check-ui`, tương phản được tính lại tự động.

## 4. Bố cục
- Căn trái. Nội dung đọc tối đa 70 ký tự mỗi dòng.
- Từ 1024px: nội dung và khung chi tiết 288px bên phải. Nhỏ hơn: khung nằm ngay dưới mục đang chọn.
- Dưới 768px: bảng đổi thành danh sách, không bắt cuộn ngang.
- Vùng bấm tối thiểu 44px.
- Chia khối bằng khoảng trắng và đường kẻ mảnh. Không bọc mọi thứ trong thẻ.

## 5. Trạng thái bắt buộc của mỗi màn hình
| Trạng thái | Cách làm |
|---|---|
| Đang tải | Giữ đúng kích thước vùng, có chữ "Đang tải" |
| Trống | Nói vì sao trống và việc làm tiếp |
| Lỗi | Nêu chỗ sai, cách sửa, nút thử lại; giữ dữ liệu cũ |
| Không có quyền | Giống không tìm thấy |
| Đang lưu, đã lưu, mất mạng | Chữ kèm thời điểm, không chỉ biểu tượng |
| Xung đột | Hiện cả hai bản, không tự ghi đè |
| Đã khóa | Nêu lý do cạnh nút |

## 6. Màn hình còn lại
**Đơn đào tạo:** bốn trạng thái chỗ là bộ lọc, cộng đúng bằng số đã mua. Nhập Excel gồm xem trước, lỗi theo dòng, rồi mới xác nhận.

**Soạn bài:** cây nội dung bên trái, bài ở giữa, thuộc tính bên phải. Có nút lên và xuống thay cho kéo thả. Sáu khối: chữ, ảnh, video, tệp, trắc nghiệm, tình huống.

**Làm bài thi:** chỉ có câu hỏi, giờ còn lại, trạng thái lưu và nút nộp. Đồng hồ theo giờ máy chủ. Mất mạng thì giữ đáp án qua `shared/lib/draft.ts` và tự gửi lại. Trước khi nộp nêu số câu bỏ trống.

## 7. Chuyển động
120–180 ms, chỉ khi người dùng thao tác. Không có hiệu ứng khi cuộn hay khi tải trang. Tắt hẳn theo `prefers-reduced-motion`.

## 8. Tiếp cận: WCAG 2.1 AA
- Làm được mọi việc bằng bàn phím. Đóng khung hay hộp thoại thì trả tiêu điểm về nút đã mở.
- Dùng thẻ thật: `button`, `a`, `table`, `dialog`, `label`.
- Trạng thái mới thông báo bằng `role="status"` hoặc `aria-live`.
- Dùng được ở 360px và khi phóng chữ 200%.

## 9. Lời viết
- Nút nói đúng việc: "Công bố 18 kết quả", không ghi "Xác nhận".
- Lỗi: "Dòng 14 thiếu email. Sửa trong file rồi tải lại."
- Một tên cho một thứ: học viên, lớp, đơn, chỗ, bằng chứng, công bố.
- Viết hoa chữ đầu câu, không viết hoa cả nhãn.
- Dữ liệu giả phải ghi "Dữ liệu mẫu".

## 10. Cấm, có kiểm máy: `node scripts/check-ui.mjs`
| Mã | Luật |
|---|---|
| UI01 | Màu viết rời |
| UI02 | Cỡ chữ, khoảng cách, bo góc tùy ý như `text-[13px]` |
| UI03 | Style nội tuyến |
| UI04 | Nhãn in hoa, giãn chữ |
| UI05 | Gradient, kính mờ, hoạt ảnh trang trí. Minh họa và màu khối lớn thì được |
| UI06 | Bỏ viền tiêu điểm |
| UI07 | `div` hoặc `span` làm nút |
| UI08 | Ảnh thiếu `alt` |
| UI09 | Chèn HTML thô |
| UI10 | Lưu trong trình duyệt ngoài `draft.ts` |
| UI11 | Mũi tên, dấu tích, emoji trang trí |
| UI12 | `tabIndex` dương |
| UI13 | Chữ tiếng Việt ngoài `shared/i18n` |
| UI14 | Tương phản dưới 4,5 cho chữ, dưới 3 cho viền ô nhập |

Máy không kiểm được, phải nhìn: dãy thẻ giống nhau, nhiều nút chính, bảng cuộn ngang trên điện thoại, câu chữ mơ hồ.

## 11. Nguồn tham khảo
Luật được rút gọn từ taste-skill 2.6 (MIT), frontend-design và Design của Anthropic, rồi chỉnh cho nghiệp vụ này. taste-skill và frontend-design chỉ dùng ở gói 1.0 để tìm hướng. Không dùng font đi kèm taste-skill vì thiếu dấu tiếng Việt.
