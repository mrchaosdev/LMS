// Họa tiết của hướng C. Mỗi lĩnh vực một cách đo, vẽ trong khung 600 x 600.
// k là độ lệch: 0 là đúng chuẩn, 1 là lệch nhiều nhất. Bản HTML tĩnh đã vẽ sẵn ở k = 0.
(() => {
  const T = Math.PI * 2;
  const f = (n) => n.toFixed(1);
  const line = (pts, close) => "M" + pts.map(([x, y]) => f(x) + " " + f(y)).join("L") + (close ? "Z" : "");
  const polar = (cx, cy, n, r) => Array.from({ length: n }, (_, i) => { const a = (i / n) * T; const q = r(a); return [cx + q * Math.cos(a), cy + q * Math.sin(a)]; });
  const dot = (x, y, r) => `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0Z`;
  const W = [2, 2, 14, 2, 2, 5, 2, 26, 2, 2, 5, 2, 14, 2, 2];
  window.PATTERNS = {
    // Vòng dung sai: lệch thì méo, đúng thì tròn đồng tâm.
    "chat-luong": (k) => W.map((w, i) => {
      const R = 40 + i * 20;
      return { w, d: line(polar(300 + k * 26 * Math.sin(i * 1.7), 300 + k * 26 * Math.cos(i * 1.3), 120, (a) => R + k * (16 * Math.sin(3 * a + i * 0.6) + 9 * Math.sin(7 * a - i))), true) };
    }),
    // Đường đồng mức.
    "moi-truong": (k) => Array.from({ length: 17 }, (_, i) => ({
      w: i % 4 === 0 ? 6 : 2,
      d: line(polar(250 + i * 6, 330 - i * 5, 110, (a) => (24 + i * 25) * (1 + (0.17 + k * 0.12) * Math.sin(2 * a + 0.8 + i * 0.05) + (0.09 + k * 0.08) * Math.sin(3 * a - i * 0.12 + k * 2) + 0.05 * Math.cos(5 * a + k * 3))), true),
    })),
    // Đường tải trọng võng quanh một điểm tựa.
    "an-toan": (k) => Array.from({ length: 23 }, (_, i) => {
      const y0 = -60 + i * 32;
      return { w: i % 5 === 2 ? 15 : 5, d: line(Array.from({ length: 61 }, (_, j) => { const x = j * 10; const g = Math.exp(-((x - 300) ** 2) / 14000); const v = Math.exp(-((y0 - 250) ** 2) / 52000); return [x, y0 + (95 + k * 110) * g * v + k * 14 * Math.sin(x / 26 + i)]; })) };
    }),
    // Phụ tải 24 giờ, mỗi cột một mức.
    "nang-luong": (k) => Array.from({ length: 24 }, (_, i) => {
      const day = 0.5 + 0.34 * Math.sin((i - 7) / 24 * T) + 0.14 * Math.sin((i - 3) / 24 * T * 2.6);
      const h = 60 + 440 * Math.max(0.04, day + k * 0.38 * Math.sin(i * 2.4));
      const x = 6 + i * 25;
      return { fill: 1, d: `M${x} 600V${f(600 - h)}h13V600Z` };
    }),
    // Rãnh khóa: các chốt phải thẳng hàng thì ổ mới mở.
    "thong-tin": (k) => {
      const out = [];
      for (let i = 0; i < 12; i++) {
        const cut = 300 + k * 120 * Math.sin(i * 1.9);
        const n = [3, 5, 2, 6, 4, 7, 3, 5, 2, 6, 4, 3][i];
        const x = 10 + i * 50;
        for (let j = 0; j < 14; j++) {
          const y = cut + 8 + j * 36, z = cut - 34 - j * 36;
          out.push({ fill: 1, d: j < n ? `M${x} ${f(y)}h30v26h-30Z` : dot(x + 15, y + 13, 4) });
          out.push({ fill: 1, d: j < 8 - n ? `M${x} ${f(z)}h30v26h-30Z` : dot(x + 15, z + 13, 4) });
        }
      }
      return out;
    },
    // Khuẩn lạc trên đĩa cấy, xếp theo góc vàng.
    "thuc-pham": (k) => Array.from({ length: 230 }, (_, i) => {
      const a = i * (2.39996 + k * 0.045), r = 21 * Math.sqrt(i + 0.5);
      return { fill: 1, d: dot(300 + r * Math.cos(a), 300 + r * Math.sin(a), 3 + 9.5 * Math.abs(Math.sin(i * 0.034 + 0.35)) + k * 3 * Math.sin(i)) };
    }),
    // Quỹ đạo bánh răng.
    "o-to": (k) => [0, 1, 2].map((q) => ({
      w: 2.5,
      d: line(Array.from({ length: 721 }, (_, i) => { const a = (i / 720) * T * 5; const R = 205 - q * 44, m = 95 - q * 12; return [300 + R * Math.cos(a) + m * Math.cos(a * (3.4 + k * 0.06) + q), 300 + R * Math.sin(a) - m * Math.sin(a * (3.4 + k * 0.06) + q)]; })),
    })),
  };
})();
