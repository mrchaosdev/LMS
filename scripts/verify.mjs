// Chạy nghiệm thu một lượt. Lượt sau chỉ chạy lại mục hỏng, mỗi mục một lần.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { loadState, saveState, readJson, ROOT, at } from "./lib.mjs";

const s = loadState();
if (!["test", "retest"].includes(s.step)) {
  console.error(`Chưa đến bước kiểm thử (đang ở ${s.step}).`); process.exit(1);
}
const items = readJson("tests/acceptance.json")[s.phase];
const todo = s.step === "test" ? items : items.filter((i) => s.results[i.id] !== "ĐẠT");
mkdirSync(at("reports", s.phase), { recursive: true });

const MISSING = /no tests? found|no test target|no such file or directory|cannot find module|command not found|: not found|could not determine executable/i;
for (const i of todo) {
  const t0 = Date.now();
  const r = spawnSync("bash", ["-c", i.run], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28, timeout: (i.timeoutMinutes || 10) * 60000 });
  const out = `${r.stdout || ""}\n${r.stderr || ""}`;
  let v = r.status === 0 ? "ĐẠT" : "HỎNG";
  if (r.status !== 0 && MISSING.test(out)) v = "CHƯA KIỂM";
  // cargo trả về thành công cả khi không có test nào.
  if (i.kind === "cargo" && r.status === 0) {
    const n = [...out.matchAll(/(\d+) passed/g)].reduce((a, m) => a + Number(m[1]), 0);
    if (n === 0) v = "CHƯA KIỂM";
  }
  const log = `reports/${s.phase}/${i.id}${s.step === "retest" ? "-lan2" : ""}.log`;
  writeFileSync(at(log), out);
  s.results[i.id] = v;
  if (s.step === "retest") s.retested.push(i.id);
  console.log(`| ${i.name} | ${v} | ${((Date.now() - t0) / 1000).toFixed(1)} giây | ${log} |`);
}
const bad = items.filter((i) => s.results[i.id] !== "ĐẠT");
if (!bad.length) s.step = "done";
else if (s.step === "test") s.step = "fix";
else { s.step = "blocked"; s.blocked = "vẫn chưa đạt sau khi chạy lại: " + bad.map((i) => i.id).join(", "); }
saveState(s);
console.log(`Bước tiếp theo: ${s.step}`);
process.exit(bad.length ? 1 : 0);
