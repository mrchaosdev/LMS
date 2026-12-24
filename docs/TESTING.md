# Kiểm thử: code xong mới test

```
contract -> code -> review -> test -> done
                               |
                               v hỏng
                              fix -> retest -> done
                                       |
                                       v vẫn hỏng
                                    blocked: chờ người quyết
```

| Bước | Được làm | Muốn đi tiếp |
|---|---|---|
| contract | Sửa `contracts/` | Đánh dấu xong gói contract |
| code | Viết code và viết test, không chạy test | Mọi gói code xong; cấu trúc, giao diện, biên dịch đều sạch |
| review | Rà SECURITY.md, sửa lỗi | Gói rà xong; kiểm máy lại sạch |
| test | `verifier` chạy `node scripts/verify.mjs` một lần | Mọi mục ĐẠT |
| fix | Chỉ sửa mục hỏng | Kiểm máy sạch |
| retest | Chạy lại đúng mục hỏng, một lần | ĐẠT, nếu không thì dừng |

Lệnh: `node scripts/phase.mjs status | done <gói> | next | advance | unblock <lý do>`

## Kết quả
- **ĐẠT**: chạy thật và thành công.
- **HỎNG**: chạy và thất bại. Lúc được lúc không cũng là hỏng.
- **CHƯA KIỂM**: thiếu test hoặc công cụ. Không được tính là đạt. Bộ test không có test nào cũng rơi vào đây.

Danh sách nghiệm thu: `tests/acceptance.json`. Log: `reports/<giai đoạn>/`.

## Chuẩn bị trước khi sang bước test
- PostgreSQL đang chạy, có biến `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`.
- GĐ0 gói 0.4: thêm `@playwright/test` và `playwright.config.ts`, cài k6.

## Tiêu chí tải của GĐ0
1.000 người làm bài 10 phút rồi nộp trong 10 giây. 95% yêu cầu dưới 500 ms, lỗi dưới 0,1%. Mọi đáp án đã báo lưu đều đọc lại được đúng.

## Giới hạn
- Hook là rào nhắc việc cho agent, không phải hàng rào bảo mật. Lệnh shell vẫn có thể ghi file.
- Một lượt đủ để đi tiếp ở GĐ0–GĐ3. Ở GĐ4, mỗi lần sửa thanh toán, phân quyền hoặc chấm điểm phải kiểm lại phần đó.
- Kết quả tải trên máy phát triển không thay cho kết quả trên hạ tầng thật.
