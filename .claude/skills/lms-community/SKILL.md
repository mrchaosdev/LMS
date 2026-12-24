---
name: lms-community
description: Luật hỏi đáp, bình luận, đánh giá, bài viết, trang cá nhân, tìm kiếm và kiểm duyệt. Dùng khi làm chỗ nào người dùng viết nội dung cho người khác đọc.
---
# Cộng đồng

- Nội dung lưu dạng Markdown rút gọn. Máy chủ lọc khi xuất ra, chỉ cho danh sách thẻ định sẵn. Không dùng `dangerouslySetInnerHTML` với chuỗi chưa lọc.
- Link do người dùng nhập: chỉ `https`, thêm `rel="nofollow ugc noopener"`.
- Quyền đọc và viết kiểm trong SQL: phải thuộc lớp hoặc khóa đó. Tìm kiếm dùng chung điều kiện này, không lọc sau khi tìm.
- Nhắc tên chỉ gợi ý người cùng phạm vi. Không trả email.
- Sửa thì ghi "đã sửa" và giữ bản cũ cho người kiểm duyệt. Xóa thì để lại chỗ trống nếu có trả lời bên dưới.
- Đánh giá khóa: chỉ người đã học, một người một lần. Không ẩn đánh giá thấp vì lý do doanh số.
- Bài viết công khai phải duyệt trước. Báo cáo xấu vào hàng chờ; quyết định có lý do, có nhật ký, có đường khiếu nại.
- Giới hạn tốc độ gửi theo người. Gửi trùng nhờ `Idempotency-Key`.
- Trang cá nhân mặc định riêng tư. Từng mục có công tắc riêng.
- Câu hỏi trong bài không được lộ đáp án bài thi: người kiểm duyệt gỡ được ngay.
- Tìm tiếng Việt: khớp cả có dấu và không dấu.
