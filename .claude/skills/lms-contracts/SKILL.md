---
name: lms-contracts
description: Sửa lược đồ database và OpenAPI của LMS. Dùng ở bước contract, trước khi viết code.
---
# Chốt hợp đồng

1. Viết luồng người dùng thành các lệnh gọi API, gồm cả lỗi và gửi trùng.
2. Sửa `contracts/schema.sql` là trạng thái cuối, và thêm migration mới tạo ra đúng trạng thái đó. Không sửa migration đã chạy.
3. Luật mà vi phạm sẽ mất tiền, sai điểm hoặc lộ dữ liệu: đặt ràng buộc hoặc trigger, thêm phép thử vào `tests/db/rules.sql`.
4. Sửa `contracts/api.yaml`: mỗi thao tác có `operationId`, đủ mã lỗi, giới hạn độ dài.
5. Kiểm: `npx @redocly/cli lint contracts/api.yaml`.

Quy ước:
- Lệnh ghi có thể gửi lại phải nói rõ gửi lần hai thì sao: số thứ tự tăng dần, `Idempotency-Key`, hoặc trả kết quả cũ.
- Danh sách phân trang bằng `cursor`, tối đa 100 dòng.
- Không có quyền trả 404. Chỉ dùng 403 khi người gọi được biết đối tượng tồn tại.
- Không trả trường chỉ để "biết đâu cần". Không bao giờ trả `answer_key`, băm mật khẩu, token.
