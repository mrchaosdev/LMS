# LMS TÜV NORD Việt Nam: bộ khởi động

Khung dự án cho Claude Code: luật giao diện, kiến trúc, database, API, 6 skill, 5 agent và khóa tự động "code xong mới test".

## Chạy thử trên máy
Cần Rust, Node 22+, Docker.
```sh
git init
cp .env.example .env
docker compose up -d --wait
npm install
npm run dev                      # http://localhost:5173, hiện là khung trống
```
Mở cửa sổ khác để chạy máy chủ:
```sh
set -a; . ./.env; set +a
psql "$DATABASE_URL" -f server/migrations/0001_init.sql
cargo run -p lms-api
```

Mở Claude Code tại thư mục này và đồng ý cho dự án dùng hook.

## Cài skill thiết kế
Trong thư mục dự án:
```sh
DISABLE_TELEMETRY=1 npx skills add https://github.com/Leonxlnx/taste-skill --skill design-taste-frontend
```
Trong Claude Code: `/plugin install frontend-design@claude-plugins-official`

taste-skill có một hook riêng chạy khi Claude dừng lượt. Bản này đã đọc mã ở commit `bada7b7`; xem lại nếu cài bản mới hơn.

## Giao việc cho Claude Code
Muốn chốt giao diện trước:

> Dùng agent ui-designer dựng ba hướng thiết kế theo skill lms-design. Cho tôi xem rồi dừng.

Muốn làm phần lõi:

> Làm GĐ0 theo skill lms-phase. Code xong hết mới cho verifier kiểm thử. Dừng khi có kết quả.

Xem tiến độ: `node scripts/phase.mjs status`

## Đang có gì
| Phần | Tình trạng |
|---|---|
| Database | Đủ bảng cho GĐ0–GĐ4, luật quan trọng giữ bằng trigger |
| API | Hợp đồng GĐ0; mới có mẫu `health` và lưu đáp án |
| Giao diện | Khung trống. Agent dựng ba hướng để bạn chọn trước khi code |
| SCORM, đăng nhập, thanh toán, soạn bài | Chưa code, đã có gói việc |

## Tài liệu
`docs/ARCHITECTURE.md`, `docs/STRUCTURE.md`, `docs/UI-RULES.md`, `docs/SECURITY.md`, `docs/TESTING.md`, `docs/OPERATIONS.md`, `docs/PLAN.md`
