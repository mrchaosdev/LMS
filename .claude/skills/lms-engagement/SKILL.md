---
name: lms-engagement
description: Luật điểm XP, cấp độ, huy hiệu, chuỗi ngày, bảng xếp hạng, thử thách, đổi quà. Dùng khi chạm tới bất kỳ thứ gì cộng điểm hoặc xếp hạng, ở máy chủ hay màn hình.
---
# Điểm thưởng và xếp hạng

**Sổ điểm**
- Một bảng chỉ thêm. Mỗi dòng có người, luật, nguồn, số điểm, lúc ghi. Duy nhất theo (người, luật, nguồn): gửi lại không cộng thêm.
- Chỉ máy chủ ghi điểm, trong cùng giao dịch với việc sinh ra điểm. Trình duyệt không có API cộng điểm.
- Thu hồi kết quả thì ghi dòng âm trỏ về dòng gốc. Không sửa, không xóa.
- Đổi luật điểm chỉ áp dụng cho việc xảy ra sau đó.
- Điểm từ gói SCORM do trình duyệt báo: chỉ cộng mức thấp, có trần ngày. Điểm cao chỉ từ bài thi do máy chủ chấm.
- Điểm đổi quà là số dư riêng, không làm giảm điểm xếp hạng. Đổi quà khóa dòng quà trước khi trừ.

**Cấp độ, huy hiệu, chuỗi ngày**
- Cấp độ tính từ tổng điểm cao nhất từng đạt, nên không tụt.
- Huy hiệu lưu lý do, nguồn và lúc cấp. Người dùng luôn thấy còn thiếu gì.
- Ngày học tính theo Asia/Ho_Chi_Minh. Có ngày giữ chuỗi. Người dùng tắt được chuỗi ngày.

**Bảng xếp hạng**
- Phạm vi: lớp, phòng ban, doanh nghiệp, toàn hệ thống. Lọc phạm vi trong SQL theo người gọi.
- Bằng điểm thì cùng hạng. Luôn trả kèm hạng của người gọi, kể cả khi nằm ngoài trang đầu.
- Toàn hệ thống mặc định dùng biệt danh. Người đã ẩn không xuất hiện ở bất kỳ phạm vi nào, kể cả với quản lý.
- Không hiện điểm thi, số lần trượt, lý do trượt, email.

**Màn hình**
- Khen ngắn, đúng lúc, tắt được, tôn trọng `prefers-reduced-motion`. Không chen vào lúc đang thi.
- Không dọa mất chuỗi, không đếm ngược giả, không so sánh làm bẽ mặt người đứng cuối.

**Xong khi** có ca thử: cộng trùng, cộng đồng thời, thu hồi, bằng điểm, ẩn tên, khác doanh nghiệp.
