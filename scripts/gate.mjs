// Hook PreToolUse: chặn test khi code chưa xong và chặn ghi sai thư mục.
// Đây là rào nhắc việc, không phải hàng rào bảo mật: lệnh shell vẫn có thể ghi file.
import { existsSync, readFileSync } from "node:fs";
import { at, loadState, rel } from "./lib.mjs";

const deny = (m) => { console.error("BỊ CHẶN: " + m); process.exit(2); };
let input;
try { input = JSON.parse(readFileSync(0, "utf8")); } catch { deny("không đọc được dữ liệu hook"); }

const agent = input.agent_type || "main";
const s = loadState();
const OWN = { "api-rust": ["server/"], "web-ui": ["web/"], scorm: ["scorm/"], "ui-designer": ["design/"], verifier: [] };
const CODE = ["server/", "web/", "scorm/", "tests/", "ops/"];
const under = (p, list) => list.some((d) => p.startsWith(d));

if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(input.tool_name)) {
  const p = rel(input.tool_input?.file_path || input.tool_input?.notebook_path || "");
  if (p.startsWith("..")) process.exit(0);
  if (p === ".phase.json") deny("trạng thái chỉ đổi bằng `node scripts/phase.mjs`.");
  if (OWN[agent] && !under(p, OWN[agent])) deny(`${agent} chỉ được ghi trong ${OWN[agent].join(", ") || "(không thư mục nào)"}. Báo phiên chính nếu cần đổi ${p}.`);
  if (p.startsWith("web/src/features/") && !existsSync(at("design/DIRECTION.md"))) deny("chưa có design/DIRECTION.md. Chốt thiết kế ở gói 1.0 trước.");
  if (p.startsWith("contracts/") && s.step !== "contract") deny(`contracts/ đã chốt (đang ở bước ${s.step}).`);
  if (under(p, CODE) && !["code", "review", "fix"].includes(s.step)) deny(`không sửa code ở bước ${s.step}.`);
}

if (input.tool_name === "Bash") {
  const cmd = String(input.tool_input?.command || "");
  const start = String.raw`(?:^|[\n;&|(]\s*)(?:[A-Za-z_]\w*=\S*\s+)*(?:sudo\s+|time\s+|timeout\s+\S+\s+)*`;
  const TEST = new RegExp(start + String.raw`(?:cargo\s+(?:\+\S+\s+)?(?:test|t|nextest|bench)\b|(?:npm|pnpm|yarn|bun)\s+(?:run\s+|exec\s+)?(?:test|t|vitest|playwright)\b|(?:npx\s+(?:--yes\s+|-y\s+)?)?(?:vitest|jest)\b|(?:npx\s+(?:--yes\s+|-y\s+)?)?playwright\s+test\b|k6\s+run\b|bash\s+tests/)`);
  if (TEST.test(cmd)) deny(`không gọi test trực tiếp. Viết xong mọi gói, rồi verifier chạy \`node scripts/verify.mjs\`. Đang ở ${s.phase}, bước ${s.step}.`);
  if (/scripts\/verify\.mjs/.test(cmd)) {
    if (!["main", "verifier"].includes(agent)) deny("chỉ verifier được chạy kiểm thử.");
    if (!["test", "retest"].includes(s.step)) deny(`chưa đến bước kiểm thử (đang ở ${s.step}).`);
  }
  if (/scripts\/phase\.mjs\s+(?!status)/.test(cmd) && agent !== "main") deny("chỉ phiên chính được đổi bước.");
}
process.exit(0);
