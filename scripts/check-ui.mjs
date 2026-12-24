import { existsSync, readFileSync } from "node:fs";
import { at, walk, report } from "./lib.mjs";

const E = [];
const RULES = [
  ["UI01", /#[0-9a-fA-F]{3,8}\b(?![\w-])|\b(?:rgb|hsl|oklch)a?\(/, "màu viết rời, dùng token"],
  ["UI02", /\b(?:text|p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|gap|rounded|leading|tracking|bg|border|shadow|font)-\[/, "giá trị tùy ý, dùng token"],
  ["UI03", /\bstyle=\{\{/, "style nội tuyến"],
  ["UI04", /\b(?:uppercase|tracking-(?:wide|wider|widest))\b/, "không dùng nhãn in hoa giãn chữ"],
  ["UI05", /\b(?:bg-gradient|bg-linear|bg-radial|from-|via-|backdrop-blur|animate-(?:pulse|bounce|ping))/, "không gradient, kính mờ, hoạt ảnh trang trí"],
  ["UI06", /\boutline-none\b(?!.*focus-visible:)/, "không bỏ viền tiêu điểm"],
  ["UI07", /<(?:div|span|li|td|tr)\b[^>]*\bonClick=/, "phần tử bấm được phải là button hoặc a"],
  ["UI08", /<img\b(?![^>]*\balt=)/, "ảnh thiếu alt"],
  ["UI09", /dangerouslySetInnerHTML/, "không chèn HTML thô"],
  ["UI10", /\b(?:localStorage|sessionStorage)\b/, "không lưu trong trình duyệt ngoài shared/lib/draft.ts"],
  ["UI11", /[→←↗✓✔✗✨🚀]/u, "không dùng ký tự trang trí, viết bằng chữ"],
  ["UI12", /\btabIndex=\{?["']?[1-9]/, "không đặt tabIndex dương"],
];
const VI = /[ăâđêôơưàáảãạèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵằắẳẵặầấẩẫậềếểễệồốổỗộờớởỡợừứửữự]/i;
for (const f of walk("web/src")) {
  if (!/\.(tsx?|css)$/.test(f) || f.endsWith("styles/tokens.css")) continue;
  let block = false;
  readFileSync(at(f), "utf8").split("\n").forEach((raw, i) => {
    let l = raw;
    if (block) { if (!l.includes("*/")) return; l = l.slice(l.indexOf("*/") + 2); block = false; }
    l = l.replace(/\/\*.*?\*\//g, "").replace(/(^|\s)\/\/.*$/, "");
    if (l.includes("/*")) { block = true; l = l.slice(0, l.indexOf("/*")); }
    for (const [id, re, why] of RULES) {
      if (id === "UI10" && f.endsWith("shared/lib/draft.ts")) continue;
      if (id === "UI11" && /shared\/i18n/.test(f) === false && f.endsWith(".css")) continue;
      if (re.test(l)) E.push(`${id} ${f}:${i + 1}: ${why}`);
    }
    if (VI.test(l) && !/shared\/i18n\/|sample\.ts$/.test(f)) E.push(`UI13 ${f}:${i + 1}: chữ giao diện phải nằm trong shared/i18n`);
  });
}

// Tương phản tính từ token, không tin số ghi trong tài liệu.
const css = "web/src/styles/tokens.css";
if (existsSync(at(css))) {
  const T = Object.fromEntries([...readFileSync(at(css), "utf8").matchAll(/--color-([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));
  const L = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
  const C = (a, b) => { const [x, y] = [L(T[a]), L(T[b])].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const need = [];
  for (const bg of ["paper", "surface", "selected"]) { for (const fg of ["ink", "muted", "brand", "ok", "wait", "bad"]) need.push([fg, bg, 4.5]); need.push(["control", bg, 3]); }
  for (const bg of ["brand", "brand-strong", "bad"]) need.push(["paper", bg, 4.5]);
  for (const [a, b, min] of need) {
    if (!T[a] || !T[b]) E.push(`UI14 ${css}: thiếu token ${T[a] ? b : a}`);
    else if (C(a, b) < min) E.push(`UI14 ${css}: ${a} trên ${b} chỉ ${C(a, b).toFixed(2)}, cần ${min}`);
  }
} else E.push(`UI14 thiếu ${css}`);
// Hai ngôn ngữ phải có cùng khóa: TypeScript kiểm trong shared/i18n.
process.exit(report("Giao diện", E));
