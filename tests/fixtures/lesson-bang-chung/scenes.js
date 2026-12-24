// Nội dung bài. Đổi chữ ở đây, không cần đụng lesson.js.
const GAUGE = `
<svg class="scene" viewBox="0 0 480 380" role="img" aria-label="Đồng hồ áp suất trên máy ép, dưới mặt đồng hồ có tem ghi hiệu chuẩn tới tháng 3 năm 2026">
  <rect width="480" height="380" fill="#cfe1df"/>
  <path d="M0 300h480v80H0z" fill="#0b2c36"/>
  <path d="M60 60h360v240H60z" fill="#17505e"/><path d="M60 60h360v26H60z" fill="#0b2c36"/>
  <path d="M212 236h36v64h-36z" fill="#8fbdbe"/>
  <circle cx="230" cy="180" r="84" fill="#0b2c36"/><circle cx="230" cy="180" r="72" fill="#fff"/>
  <path d="M178 216a64 64 0 0 1-12-40M282 144a64 64 0 0 1 12 36" stroke="#a8231b" stroke-width="8" fill="none"/>
  <g stroke="#0b2c36" stroke-width="4"><path d="M172 208l10-6M168 164l11 3M196 124l7 10M230 116v12M264 124l-7 10M292 164l-11 3M288 208l-10-6"/></g>
  <path d="M230 180l34-40" stroke="#ff7a2e" stroke-width="7" stroke-linecap="round"/><circle cx="230" cy="180" r="9" fill="#0b2c36"/>
  <g transform="rotate(-4 356 232)"><path d="M304 196h118v72H304z" fill="#ffc23d"/><g fill="#0b2c36" font-family="Lexend, sans-serif" font-size="13"><text x="318" y="217">Hiệu chuẩn tới</text><text x="318" y="241" font-size="20" font-weight="700">03/2026</text><text x="318" y="259">Số: AS-14</text></g></g>
</svg>`;

const FLOOR = `
<svg class="scene" viewBox="0 0 960 460" role="img" aria-label="Khu máy ép: bảng hướng dẫn trên tường, máy ép có đồng hồ, thùng hàng lỗi trên sàn, một công nhân đang ghi sổ">
  <rect width="960" height="460" fill="#bdd6d4"/>
  <path d="M0 340h960v120H0z" fill="#0b2c36"/><path d="M0 356h960v10H0z" fill="#ffc23d"/>
  <path d="M70 70h170v130H70z" fill="#0b2c36"/><path d="M80 80h150v110H80z" fill="#fff"/><path d="M96 100h90M96 120h116M96 140h104M96 160h70" stroke="#5f7c82" stroke-width="7"/>
  <path d="M330 90h240v250H330z" fill="#17505e"/><path d="M330 90h240v30H330z" fill="#0b2c36"/><path d="M362 150h176v96H362z" fill="#eaf2f0"/><path d="M410 150h80v46h-80z" fill="#8fbdbe"/><path d="M380 230h140v16H380z" fill="#5f7c82"/>
  <circle cx="450" cy="292" r="26" fill="#0b2c36"/><circle cx="450" cy="292" r="20" fill="#fff"/><path d="M450 292l9-11" stroke="#ff7a2e" stroke-width="4"/>
  <path d="M620 270h130v90H620z" fill="#a8231b"/><path d="M612 262h146v18H612z" fill="#0b2c36"/><path d="M640 262v-20h34v20M690 262v-30h40v30" fill="#8fbdbe"/>
  <g><path d="M812 214c0-28 76-28 76 0v132h-76z" fill="#ff7a2e"/><path d="M822 340h24v70h-24zM856 340h24v70h-24z" fill="#17505e"/><circle cx="850" cy="166" r="26" fill="#c98e66"/><path d="M818 162c0-44 64-44 64 0z" fill="#ffc23d"/><path d="M812 158h78v9h-78z" fill="#e09e12"/><path d="M786 252l40 14" stroke="#c98e66" stroke-width="14" stroke-linecap="round"/><path d="M748 226h48v60h-48z" fill="#fff" stroke="#0b2c36" stroke-width="5"/></g>
</svg>`;

const LESSON = {
  steps: ["Tình huống", "Phân biệt", "Đi xưởng", "Viết phiếu", "Kết quả"],
  gauge: {
    title: "Tem trên đồng hồ đã quá hạn. Bạn làm gì tiếp?",
    lead: "Hôm nay là tháng 12/2026. Bạn đang đánh giá khu máy ép. Tổ trưởng nói: “Đồng hồ vẫn chạy tốt mà.”",
    options: [
      { text: "Tin lời tổ trưởng rồi đi tiếp", why: "Lời nói là một đầu mối. Chưa có gì để người khác kiểm lại." },
      { text: "Viết ngay phiếu không phù hợp", why: "Hơi sớm. Có thể đồng hồ đã hiệu chuẩn mà chưa thay tem." },
      { text: "Xin xem hồ sơ hiệu chuẩn của đồng hồ AS-14", good: true, why: "Đúng. Hồ sơ gắn với đúng số đồng hồ, ai xem lại cũng ra một kết luận." },
    ],
  },
  sort: {
    title: "Cái nào người khác kiểm lại được?",
    lead: "Bằng chứng đánh giá là hồ sơ, lời nói về sự việc hay điều quan sát được, có liên quan tới yêu cầu đang xét và kiểm chứng được.",
    items: [
      { text: "Phiếu hiệu chuẩn AS-14, ngày 12/03/2025", good: true, why: "Có số hiệu, có ngày. Tìm lại được." },
      { text: "“Xưởng này nhìn chung làm ăn cẩn thận”", good: false, why: "Đây là cảm nhận. Mỗi người thấy một khác." },
      { text: "Công nhân vận hành kể lại ba bước họ vừa làm", good: true, why: "Người làm việc đó nói về việc của mình, và bạn đối chiếu được với hướng dẫn." },
      { text: "Nghe phòng khác nói khu này hay bỏ kiểm tra", good: false, why: "Tin truyền miệng. Dùng để biết nên hỏi gì, không dùng để kết luận." },
      { text: "Bạn thấy hai thùng hàng lỗi không có thẻ", good: true, why: "Quan sát trực tiếp. Ghi thêm chỗ, giờ, số thùng." },
      { text: "“Năm ngoái đánh giá không sao cả”", good: false, why: "Kết quả cũ không cho biết hôm nay ra sao." },
    ],
  },
  floor: {
    title: "Đi một vòng khu máy ép",
    lead: "Bấm vào bốn chỗ được đánh số. Mỗi chỗ cho bạn một ghi chép.",
    spots: [
      { x: 16, y: 29, name: "Hướng dẫn trên tường", note: "HD-07, bản 3. Mục 4: dùng đồng hồ còn hạn hiệu chuẩn, kiểm tem đầu ca." },
      { x: 47, y: 63, name: "Đồng hồ máy ép", note: "AS-14. Tem hết hạn 03/2026. Phòng thiết bị không có phiếu nào mới hơn 12/03/2025." },
      { x: 71, y: 67, name: "Thùng hàng lỗi", note: "Thùng đỏ, có thẻ, có người ký. Không thấy vấn đề." },
      { x: 80, y: 55, name: "Sổ kiểm đầu ca", note: "Ô “kiểm tem đồng hồ” để trống từ 01/12 tới 18/12/2026." },
    ],
  },
  report: {
    title: "Ghép phiếu không phù hợp",
    lead: "Phiếu tốt có ba phần. Người chưa tới xưởng đọc xong phải hiểu và kiểm lại được.",
    parts: [
      { name: "Yêu cầu", options: [
        { text: "Đồng hồ phải tốt", why: "Không biết yêu cầu nằm ở đâu." },
        { text: "HD-07 bản 3, mục 4: dùng đồng hồ còn hạn hiệu chuẩn", good: true, why: "Chỉ rõ tài liệu, bản và mục." },
        { text: "Theo thông lệ chung của ngành", why: "Thông lệ không phải yêu cầu đã cam kết." },
      ] },
      { name: "Bằng chứng", options: [
        { text: "Tổ trưởng tỏ ra lúng túng khi được hỏi", why: "Thái độ không chứng minh điều gì." },
        { text: "Nhiều đồng hồ trong xưởng có vẻ đã cũ", why: "Bao nhiêu, cái nào? Không kiểm lại được." },
        { text: "Đồng hồ AS-14 đang dùng, tem hết hạn 03/2026, không có phiếu mới hơn", good: true, why: "Có số hiệu, ngày và điều đã tra." },
      ] },
      { name: "Không phù hợp", options: [
        { text: "Đồng hồ AS-14 vẫn được dùng sau khi hết hạn hiệu chuẩn", good: true, why: "Nói đúng sự việc, vừa đủ với bằng chứng." },
        { text: "Hệ thống quản lý thiết bị đã sụp đổ", why: "Rộng hơn bằng chứng rất nhiều." },
        { text: "Tổ trưởng thiếu trách nhiệm", why: "Phiếu nói về việc, không phán xét người." },
      ] },
    ],
  },
  end: {
    keep: [
      "Trước khi ghi, tự hỏi: người khác có kiểm lại được không?",
      "Lời kể và cảm giác giúp bạn biết nên xem gì tiếp.",
      "Kết luận chỉ rộng bằng đúng bằng chứng đang có.",
    ],
  },
};
