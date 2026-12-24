# Cấu trúc thư mục

```
contracts/            Nguồn sự thật. Chỉ phiên chính sửa, ở bước contract
  schema.sql          Trạng thái cuối của database
  api.yaml            OpenAPI 3.1
design/               Ba hướng thiết kế và DIRECTION.md đã duyệt
server/
  migrations/         0001_*.sql, chỉ thêm file mới, không sửa file đã chạy
  crates/domain/      Luật thuần: chấm điểm, điều kiện đạt. Không I/O
  crates/store/       Nơi duy nhất chứa SQL và transaction
  crates/integrations/ Kho tệp, thư, thanh toán, hóa đơn
  crates/api/         HTTP, phiên đăng nhập, tác vụ nền
    tests/            Test qua HTTP với database thật
scorm/
  package/            Rust: kiểm và nhập gói, xuất gói
  player/             TypeScript: trình chạy trong iframe
web/src/
  app/                Định tuyến, khung trang, provider
  features/<tên>/     Một nghiệp vụ: trang, component, model, gọi API
    index.ts          Phần duy nhất được dùng từ bên ngoài
  shared/ui/          Component dùng chung, không biết nghiệp vụ
  shared/lib/         Hàm dùng chung
  shared/i18n/        Toàn bộ chữ giao diện, vi và en
  styles/tokens.css   Nguồn duy nhất cho màu, chữ, bo góc
tests/                db, e2e, load, fixtures; acceptance.json là danh sách nghiệm thu
ops/                  Triển khai, sao lưu, khôi phục
scripts/              Khóa bước và luật kiểm máy
docs/                 Tài liệu
```

## Chiều phụ thuộc
```
domain <- store         <- api        shared <- features <- app
domain <- integrations  <- api        (feature không dùng feature khác)
domain <- scorm/package <- api
```

## Một chức năng đi qua đâu
Ví dụ lưu đáp án, đã code sẵn làm mẫu:
1. `contracts/api.yaml`: `PUT /attempts/{id}/answers/{id}`
2. `api/src/exam.rs`: đọc và kiểm đầu vào, không có SQL
3. `store/src/exam.rs`: một câu SQL vừa kiểm quyền vừa ghi
4. `schema.sql`: trigger chặn lưu sau khi nộp hoặc hết giờ
5. `api/src/problem.rs`: đổi lỗi thành mã trong hợp đồng

## Luật kiểm máy: `node scripts/check-structure.mjs`
| Mã | Luật |
|---|---|
| ST01 | Thư mục gốc chỉ có mục đã khai báo |
| ST02 | Crate chỉ phụ thuộc theo sơ đồ, không thêm crate lạ |
| ST03 | `domain` không dùng axum, sqlx, tokio |
| ST04 | File code tối đa 400 dòng |
| ST05 | SQL chỉ nằm trong `store` |
| ST06 | Không `unwrap()` ngoài test |
| ST07 | Không ghép chuỗi SQL |
| ST08 | File web nằm trong `app`, `features` hoặc `shared` |
| ST09 | Dùng `@/` thay cho `../../` |
| ST10 | Đúng chiều phụ thuộc web |
| ST11 | `postMessage` không dùng `*` |

## Đặt tên
- Rust: file `snake_case.rs`, một module một nghiệp vụ. Không có `utils`, `common`, `helpers`.
- React: component `PascalCase.tsx`, còn lại `camelCase.ts`. Mỗi file một component chính.
- Bảng số nhiều `snake_case`; tiền kết thúc `_vnd`; thời điểm `_at`; ngày `_on`.
- JSON của API dùng `camelCase`.
