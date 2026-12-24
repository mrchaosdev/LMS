# Bảo mật

Bước `review` phải trả lời từng mục bằng tên file và dòng. Mục chưa làm thì ghi "chưa làm", không bỏ qua.

## Truy cập
- [ ] Mỗi truy vấn dữ liệu cá nhân lọc theo người gọi trong SQL. Thử đổi id trên URL sang của người khác phải nhận 404.
- [ ] Doanh nghiệp chỉ thấy nhân viên của mình và kết quả đã công bố.
- [ ] Mật khẩu băm bằng Argon2id. Quản trị, tài chính, điều phối viên bắt buộc xác thực hai lớp.
- [ ] Cookie `__Host-lms`: Secure, HttpOnly, SameSite=Lax. Token ngẫu nhiên 32 byte, database chỉ giữ SHA-256. Đổi token khi đăng nhập và đổi quyền.
- [ ] Lệnh ghi kiểm `Origin`. Giới hạn số lần đăng nhập, mời, xác minh chứng chỉ.

## Bài thi
- [ ] API không bao giờ trả `answer_key` khi chưa công bố.
- [ ] Máy chủ quyết định giờ, điểm, số lượt.

## SCORM và tệp tải lên
- [ ] Từ chối: đường dẫn tuyệt đối hoặc có `..`, liên kết tượng trưng, tên trùng, hơn 10.000 tệp, giải nén quá 2 GB, tỷ lệ nén trên 100 lần, thiếu `imsmanifest.xml` ở gốc.
- [ ] Đọc XML không cho phép DTD và thực thể ngoài.
- [ ] Tên miền nội dung khác hẳn tên miền chính, không có cookie LMS, link ngắn hạn.
- [ ] iframe `sandbox="allow-scripts allow-forms"`. Chỉ thêm `allow-same-origin` khi gói cần và tên miền đã tách.
- [ ] `postMessage` kiểm `origin` và `source`.
- [ ] Tệp Excel: tối đa 5 MB và 5.000 dòng. Khi xuất, ô bắt đầu bằng `= + - @` được vô hiệu.

## Điểm thưởng, cộng đồng, nội bộ
- [ ] Không có API nào cho trình duyệt tự cộng điểm. Gửi lại, gửi đồng thời không cộng thêm.
- [ ] Bảng xếp hạng, tìm kiếm, nhắc tên không lộ người ngoài phạm vi, người đã ẩn, email.
- [ ] Nội dung người dùng lọc ở máy chủ; thử `<script>`, `onerror`, `javascript:` đều vô hại.
- [ ] Quản lý mất quyền với người đã chuyển khỏi đội.
- [ ] Link video và tệp nộp hết hạn, không đoán được, không xem được của người khác.

## Dữ liệu cá nhân
- [ ] Log không có email, họ tên, token, đáp án.
- [ ] Có thời hạn lưu và cách xóa cho từng loại dữ liệu. Pháp chế duyệt trước khi dùng dữ liệu thật.
- [ ] Sao lưu được mã hóa. Dữ liệu thật không đưa vào môi trường thử hay prompt.

## Trước khi mở bán
- [ ] Bên độc lập kiểm thử xâm nhập, sửa hết lỗi nghiêm trọng.
- [ ] `cargo audit` và `npm audit` không còn lỗi cao.
