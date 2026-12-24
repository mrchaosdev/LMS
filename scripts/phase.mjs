// Máy trạng thái: contract -> code -> review -> test -> (fix -> retest) -> done
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { loadState, saveState, readJson, ROOT, at } from "./lib.mjs";

const [cmd = "status", arg, ...rest] = process.argv.slice(2);
const all = readJson("scripts/packages.json");
const s = loadState();
const pk = all[s.phase].packages;
const left = (step) => pk.filter((p) => p.step === step && !s.done.includes(p.id));
const fail = (m) => { console.error("KHÔNG ĐƯỢC: " + m); process.exit(1); };

function status() {
  console.log(`${s.phase}: ${all[s.phase].title}. Bước: ${s.step}`);
  for (const p of pk) console.log(`  [${s.done.includes(p.id) ? "x" : " "}] ${p.id} (${p.step}, ${p.owner}) ${p.title}`);
  for (const [id, r] of Object.entries(s.results)) console.log(`  kiểm thử ${id}: ${r}`);
  if (s.blocked) console.log("  Đang chờ người quyết: " + s.blocked);
}
function run(label, command, args) {
  const r = spawnSync(command, args, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 });
  if (r.status === 0) return console.log("  đạt: " + label);
  const lines = `${r.stdout || ""}${r.stderr || r.error?.message || ""}`.split("\n").filter(Boolean);
  console.error(lines.slice(-40).join("\n"));
  fail(`${label} chưa sạch.`);
}
function checks() {
  run("thư mục và phân lớp", "node", ["scripts/check-structure.mjs"]);
  run("luật giao diện", "node", ["scripts/check-ui.mjs"]);
  run("biên dịch Rust", "cargo", ["check", "--workspace", "--all-targets", "--quiet"]);
  if (!existsSync(at("node_modules"))) fail("chưa cài thư viện web, chạy `npm install`.");
  run("kiểu TypeScript", "npm", ["run", "--silent", "typecheck"]);
}

if (cmd === "status") status();
else if (cmd === "done") {
  const p = pk.find((x) => x.id === arg) || fail(`không có gói ${arg} trong ${s.phase}.`);
  if (p.step !== s.step) fail(`gói ${arg} thuộc bước ${p.step}, đang ở bước ${s.step}.`);
  if (p.needs && !(existsSync(at(p.needs)) && /^Đã duyệt: /m.test(readFileSync(at(p.needs), "utf8")))) fail(`người dùng chưa duyệt: ${p.needs} phải có dòng "Đã duyệt: ...".`);
  if (!s.done.includes(arg)) s.done.push(arg);
  saveState(s); status();
} else if (cmd === "next") {
  const go = { contract: "code", code: "review", review: "test", fix: "retest" }[s.step];
  if (!go) fail(`bước ${s.step} không chuyển bằng lệnh này.`);
  const open = left(s.step);
  if (open.length) fail("còn gói chưa xong: " + open.map((p) => p.id).join(", "));
  if (s.step !== "contract") checks();
  s.step = go; saveState(s); status();
} else if (cmd === "advance") {
  if (s.step !== "done") fail("giai đoạn hiện tại chưa đạt.");
  const names = Object.keys(all), n = names[names.indexOf(s.phase) + 1];
  if (!n) fail("đã hết giai đoạn.");
  Object.assign(s, { phase: n, step: "contract", done: [], results: {}, retested: [], finished: [...s.finished, s.phase] });
  saveState(s); status();
} else if (cmd === "unblock") {
  const why = [arg, ...rest].filter(Boolean).join(" ");
  if (s.step !== "blocked") fail("không bị chặn.");
  if (why.length < 10) fail("ghi lý do người dùng cho đi tiếp.");
  s.history = [...(s.history || []), { at: new Date().toISOString(), why }];
  delete s.blocked; s.retested = []; s.step = "fix"; saveState(s); status();
} else fail("lệnh: status | done <gói> | next | advance | unblock <lý do>");
