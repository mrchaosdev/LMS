Đã duyệt: A. Hiện trường, tạm chọn theo ủy quyền, chờ xem lại
Ngày: 25/12/2026. Trưởng nhóm chọn thay theo ủy quyền chạy đêm. Người dùng chưa tự chọn. Hướng B và C giữ nguyên trong `design/b`, `design/c` để so lại.
# Hướng A. Hiện trường
Người học đi một vòng nhà máy như đánh giá viên: tới đâu, hỏi bằng chứng ở đó. Trang công khai kể câu chuyện này bằng cảnh vẽ. Trang làm việc chỉ giữ lại đồ vật của hiện trường: mũ bảo hộ, bảng kẹp, thẻ màu.
## 1. Token
Chép nguyên khối vào `web/src/styles/tokens.css`. Tên cũ giữ nguyên, nhóm cuối là màu riêng của hướng.

```css
@theme {
  --color-*: initial;
  --color-ink: #0b2c36;
  --color-muted: #3d5b63;
  --color-paper: #ffffff;
  --color-surface: #eaf2f0;
  --color-selected: #cfe1df;
  --color-line: #c4d6d4;
  --color-control: #5f7c82;
  --color-brand: #17505e; /* Màu tạm: thay bằng mã chính thức của TÜV NORD */
  --color-brand-strong: #0b2c36;
  --color-ok: #1a5f3c;
  --color-wait: #7a4700;
  --color-bad: #a8231b;
  --color-safety: #ff7a2e;
  --color-signal: #ffc23d; --color-signal-shade: #e09e12;
  --color-mid: #2e7c86; --color-steel: #8fbdbe;
  --color-sky: #bdd6d4; --color-noon: #f3e6bd;
  --color-dusk: #f6c79c;
  --color-skin: #c98e66;
  --font-*: initial; --font-sans: "Lexend Variable", "Segoe UI", system-ui, sans-serif;
  --text-*: initial; --text-table: 0.875rem;
  --text-table--line-height: 1.45;
  --text-body: 1rem;
  --text-body--line-height: 1.6;
  --text-lesson: 1.125rem;
  --text-lesson--line-height: 1.65;
  --text-section: 1.25rem;
  --text-section--line-height: 1.35;
  --text-page: clamp(1.75rem, 3vw, 2.5rem);
  --text-page--line-height: 1.18;
  --text-question: clamp(1.5rem, 2.3vw, 2rem);
  --text-question--line-height: 1.22;
  --text-display: clamp(2rem, 4vw, 3.5rem);
  --text-display--line-height: 1.16;
  --text-hero: clamp(3.25rem, 8.6vw, 8.5rem);
  --text-hero--line-height: 1.08;
  --radius-*: initial; --radius-field: 6px;
  --radius-dialog: 14px;
  --shadow-*: initial; --shadow-float: 0 8px 28px rgb(11 44 54 / 0.18);
}
```

| Màu | Dùng |
|---|---|
| `paper` | Nền ô nhập, hộp thoại, tờ giấy trên bảng kẹp, chữ trên `brand` và `ink` |
| `surface` | Nền trang làm việc |
| `selected` | Ô đạt trong bảng, mục đang trỏ, trời buổi sáng ở trang công khai |
| `ink` | Chữ, thanh đầu trang làm việc, mặt đất, bộ lọc đang bật |
| `brand` | Dải tên lớp, khung bảng kẹp, khối doanh nghiệp |
| `safety` | Nút chính duy nhất của màn hình, bước hiện tại, kẹp giấy. Chữ trên nó luôn là `ink` |
| `signal` | Nền ô còn thiếu, mặt đất viền, khối lịch khai giảng. Chữ `ink` |
| `bad` | Nền ô không đạt với chữ `paper`, hoặc chữ báo lỗi |
| `ok`, `wait` | Chữ trạng thái đứng một mình. Trong ô bảng dùng nền như trên |
| `mid`, `steel`, `sky`, `noon`, `dusk`, `skin`, `signal-shade` | Chỉ trong minh họa và nền trời |
## 2. Tương phản
Tính bằng công thức ở cuối `scripts/check-ui.mjs`. Đủ mọi cặp máy kiểm, không cặp nào thiếu.

| Chữ | trên `paper` | trên `surface` | trên `selected` | Cần |
|---|---|---|---|---|
| `ink` | 14,71 | 12,93 | 10,85 | 4,5 |
| `muted` | 7,30 | 6,42 | 5,39 | 4,5 |
| `brand` | 8,95 | 7,87 | 6,60 | 4,5 |
| `ok` | 7,65 | 6,72 | 5,64 | 4,5 |
| `wait` | 7,70 | 6,76 | 5,68 | 4,5 |
| `bad` | 7,19 | 6,32 | 5,30 | 4,5 |
| `control` (viền) | 4,48 | 3,93 | 3,30 | 3 |

| Cặp khác | Tỉ số | Cặp khác | Tỉ số |
|---|---|---|---|
| `paper` trên `brand` | 8,95 | `ink` trên `safety` | 5,66 |
| `paper` trên `brand-strong` | 14,71 | `ink` trên `signal` | 9,13 |
| `paper` trên `bad` | 7,19 | `ink` trên `dusk` | 9,50 |
| `brand` trên `dusk` | 5,78 | `muted` trên `dusk` | 4,72 |
| `signal` trên `brand` | 5,56 | `steel` trên `ink` | 7,14 |

Cặp không đạt, không dùng cho chữ thường: `paper` trên `safety` 2,60; `safety` trên `paper` 2,60; `safety` trên `brand` 3,44; `steel` trên `brand` 4,34.
## 3. Chữ, khoảng cách, hình khối
- Font: `@fontsource-variable/lexend`, họ `"Lexend Variable"`, một font cho cả hệ thống. Đậm: 400 chữ thường, 600 nút và tên người, 700 tiêu đề, 800 tiêu đề đầu trang.
- `hero` giãn chữ -0,035em, `display` và `page` -0,02em. Đặt trong lớp CSS chung, không viết `tracking-[...]`. Chữ nhỏ nhất 14px. Số trong bảng dùng `tabular-nums`.
- Khoảng cách: 4, 8, 12, 16, 24, 32, 48. Riêng khối trang công khai cách nhau 96, điện thoại 56.
- Bo góc: ô, nút, thẻ 6px; hộp thoại và bảng kẹp 14px; hàng bảng 0. Không bóng ngoài `float`.
- Viền tiêu điểm: 3px `ink` cách 3px, kèm vòng `paper` 3px để thấy trên nền tối.
- Tên lớp có "nội bộ" và số ISO dùng khoảng trắng không ngắt.
## 4. Minh họa
- Khối phẳng nhìn ngang, không viền ngoài. Nét chỉ cho vật mảnh: dây, ống, khung, dày 4 đến 14 trong khung cao 540.
- Mặt đất `ink` có vạch `signal` 6px chạy suốt, ống `steel` ở phía sau nối các cảnh. Người cao khoảng 200 so với khung 540.
- Mỗi cảnh có một vòng kính lúp `safety` khoanh đúng bằng chứng của câu hỏi. Mỗi cảnh một kính.
- Màu chỉ lấy từ token. Tối đa một vật lớn màu `safety` ngoài kính.
- Không vẽ: logo TÜV NORD, nét mặt, mái vòm phát sáng, biểu tượng trong ô bo góc, gradient, bóng đổ, chữ trang trí. Số trên thiết bị phải là đơn vị thật như "4 °C".
## 5. Chuyển động, thay UI-RULES mục 7
| Nơi | Được phép |
|---|---|
| Trang công khai | GSAP và ScrollTrigger: cảnh dựng lên khi mở trang, cuộn thì đi qua các trạm, máy ở trạm chạy khi tới nơi hoặc khi trỏ chuột |
| Trang làm việc, trang học viên, đăng nhập | Chỉ khi thao tác, 120 đến 180 ms. Khi công bố, 18 mũ nhấc lần lượt, tổng dưới 1 giây |
| Làm bài thi | Không có chuyển động nào |

- Bọc trong `gsap.matchMedia("(prefers-reduced-motion: no-preference)")`. Người tắt chuyển động nhận lưới tĩnh đủ nội dung.
- HTML luôn ở trạng thái cuối. Chỉ JS mới đặt trạng thái đầu, nên JS lỗi thì chữ và nút vẫn hiện. Không ẩn chữ để chờ cuộn.
- Ghim và cuộn ngang chỉ từ 1180 x 720 trở lên, vì nhỏ hơn thì phần trả lời đè lên cảnh. Bấm neo hoặc Tab tới trạm nào thì cuộn tới trạm đó. Màu trời đọc từ token bằng `getComputedStyle`.
- Chỉ tải GSAP ở trang công khai. Trang làm việc dùng `transition` của CSS. GSAP dùng giấy phép riêng của hãng, cần pháp chế đọc trước khi mở bán.
## 6. Mẫu màn hình
Khung chung của trang làm việc: thanh `ink`, dải `brand` viền dưới `signal` 6px, thân `surface`. Rộng tối đa 1328px.

**6.1 Trang công khai.** Nổi bật: cảnh nhà máy liền một dải, cuộn là đi.
```
[Tên] ............ [Khóa học][Lịch][Doanh nghiệp][Tra chứng chỉ][Đăng nhập]
Bằng chứng đâu?            (chữ hero trên trời)
dẫn  [Xem lịch khai giảng]
~~~~ người + nhà máy ~~~~ trạm 1 ~~~~ ... ~~~~ trạm 7 ~~~~
[thanh 7 lĩnh vực trên mặt đất]
| lịch: nền signal | doanh nghiệp: nền brand + giá mũ | tra chứng chỉ | chân trang |
```
**6.2 Danh sách và chi tiết (lớp học).** Nổi bật: bảng bằng chứng, người còn vướng đứng trên cùng.
```
Tên lớp, tiến độ 5 bước            | giá 24 mũ
                                    | 18 trong 24 ... [Công bố 18 kết quả]
[24 Tất cả][18 Đủ][4 Thiếu][2 Không đạt]        | +--kẹp--+
Còn vướng, 6: tên | ô | ô | ô | ô | ô            | | ai ghi |
Đủ điều kiện, 18: ...                            | | lúc nào|  320px
```
Dưới 1024px bảng kẹp nằm ngay dưới hàng đang chọn. Dưới 768px mỗi học viên thành một khối, năm ô trên một hàng có nhãn.

**6.3 Soạn thảo (GĐ3).** Nổi bật: tờ giấy bài học ở giữa, hai bên lùi về nền.
```
[tên bài] [Đã lưu 14:02] .................. [Gửi duyệt]
cây nội dung 240 | tờ paper, tối đa 70 ký tự | thuộc tính 288
[Lên][Xuống]     | khối chữ, ảnh, câu hỏi...  | của khối đang chọn
```
**6.4 Làm bài thi.** Nổi bật: chỉ câu hỏi, không cảnh vẽ, không chuyển động.
```
Câu 7 trong 20 ........ Còn 31 phút ........ Đã lưu 09:14:20
            Câu hỏi (cỡ lesson, một cột 70 ký tự)
            ( ) đáp án, cả hàng bấm được, cao tối thiểu 48px
[Câu trước] [Câu sau] ............ [Nộp bài]
```
**6.5 Đăng nhập và xác thực hai lớp.** Nổi bật: cổng nhà máy bên trái, bước hai giữ nguyên cảnh, chỉ đổi tờ phiếu.
```
cổng, hàng rào, đánh giá viên | Đăng nhập        | bước 2: Nhập mã 6 số
nền selected, 5 phần          | Email, Mật khẩu  | một ô, tự nhận mã dán vào
(ẩn dưới 768px)               | [Đăng nhập]      | [Xác nhận mã]  Đăng nhập lại
```
Lỗi nằm trên ô nhập, giữ lại email, không nói tài khoản có tồn tại hay không.

**6.6 Lớp của tôi (học viên).** Nổi bật: việc phải làm tiếp là câu lớn nhất trang.
```
Việc tiếp theo: Học bài 8, "Viết phiếu không phù hợp"   [Học tiếp]
Lớp đang học: tên, ngày, năm ô điều kiện của riêng tôi (cùng thẻ màu 6.2)
Lớp đã xong: tên, ngày, [Xem chứng chỉ]
```
Học viên thấy bằng chứng của mình, không thấy tên học viên khác. Trống thì nói cách nhận lời mời.

**6.7 Xác minh chứng chỉ.** Nổi bật: câu kết luận to hơn tờ chứng chỉ.
```
Số chứng chỉ [______________] [Tra chứng chỉ]
Còn hiệu lực | Đã thu hồi | Đã thay thế      (chữ page, kèm lý do ngắn)
khóa, ngày cấp, ngày hết hạn                 | hình chứng chỉ có chữ "Mẫu"
```
Không tìm thấy thì nhắc kiểm từng ký tự. Chỉ hiện trường mà API trả về, không thêm dữ liệu cá nhân.

**6.8 Đơn đào tạo.** Nổi bật: một thanh ghế chia bốn đoạn, chiều dài đúng theo số chỗ.
```
Đơn, công ty, số chỗ đã mua                        [Nhập danh sách Excel]
[####completed####|###learning###|##invited##|..unassigned..]
[Tất cả][Chưa giao][Đã mời][Đang học][Đã học xong]  = bộ lọc, cộng đúng tổng
bảng: chỗ | người học | email | trạng thái | [Đổi người]
```
Màu đoạn: chưa giao viền đứt `control`; đã mời `signal`; đang học `mid`; học xong `brand`. Mỗi đoạn có số và chữ ở bộ lọc. "Đổi người" khóa khi đã học, nêu lý do cạnh nút.
## 7. Chuẩn để web-ui bám theo
- `a/home.html` và `a/style.css`: `.hero`, `.st`, `.rail`, `.sched`, `.biz`, `.ver`. Chế độ đi bộ theo `.walking` và `a/motion.js`.
- `a/class.html`: `.band` (tên, bước, giá mũ), `.filters`, bảng `.ev` với bốn loại `.cell`, bảng kẹp `.detail`, hộp thoại `#dlg` liệt kê người bị giữ lại.
- Cách hoạt động: `assets/class.js` (chọn ô, trả tiêu điểm, đặt chi tiết dưới hàng, lọc). Viết lại bằng React, không chép.
- Màu viết rời trong `a/style.css` có chỗ lệch nhẹ so với mục 1, ví dụ màu đỏ. Lấy mục 1 làm chuẩn.
- Không phải chuẩn: số liệu, tên người, số chứng chỉ ngắn `MAU-2027-0128` (mã thật dài từ 20 ký tự), nút "Nhắc" và "Ghi" khi chưa có API.

**SVG chuyển thành component trong `shared/ui/art`**, viết bằng JSX, tô bằng lớp `fill-*` và `stroke-*`, nhãn lấy từ i18n:

| Component | Nguồn | Dùng ở |
|---|---|---|
| `Helmet`, `HelmetRack` | `.rack`, ba kiểu: vàng, nét đứt, cam | Lớp học, doanh nghiệp |
| `Assessor` | `.walker`, có nhóm chân `.leg` và bảng `.board` | Trang công khai, đăng nhập |
| `FactoryScene` | `.hero > svg` | Trang công khai, đăng nhập (cắt phần cổng) |
| `StationQuality`, `StationEnvironment`, `StationSafety`, `StationEnergy`, `StationInfosec`, `StationFood`, `StationAutomotive` | `.st > svg` theo `id` lĩnh vực | Trang công khai |
| `Ground`, `Pipe`, `EvidenceLens` | phần chung của các cảnh, `.tag` | Mọi cảnh |
| `CertificateSheet` | `.cert` | Trang công khai, xác minh |
| `CriterionIcon` | tiêu đề cột `.ev thead svg`: bài học, chuyên cần, thực hành, bài thi, hồ sơ | Lớp học, Lớp của tôi |

Hình chỉ lặp lại điều chữ đã nói thì `aria-hidden`. Giá mũ luôn đi kèm câu "18 trong 24 học viên".
## 8. Ba điều cấm riêng
1. Không đặt chữ trắng trên cam hoặc vàng, và không có hai nút cam trên một màn hình.
2. Không đưa cảnh nhà máy vào bảng, form, bài thi. Trang làm việc chỉ có mũ, bảng kẹp và biểu tượng cột.
3. Không dùng mũ hay màu để thay chữ: trạng thái nào cũng phải đọc được khi in đen trắng.
