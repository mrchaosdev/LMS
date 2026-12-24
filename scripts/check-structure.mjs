import { existsSync, readFileSync, readdirSync } from "node:fs";
import { at, walk, report } from "./lib.mjs";

const E = [];
const TOP = new Set([".claude", ".git", ".gitignore", ".env", ".env.example", ".dev-login", ".phase.json", ".github", "CLAUDE.md", "README.md", "Cargo.toml", "Cargo.lock",
  "package.json", "package-lock.json", "playwright.config.ts", "compose.yaml", "contracts", "design", "docs", "ops", "reports", "scorm", "scripts", "server", "tests", "web", "node_modules", "target", "test-results"]);
for (const n of readdirSync(at("."))) if (!TOP.has(n)) E.push(`ST01 ${n}: không thuộc cấu trúc gốc`);

// Lớp Rust: domain không phụ thuộc gì; store và integrations chỉ thấy domain; api thấy tất cả.
const ALLOW = {
  "server/crates/domain": [], "server/crates/store": ["lms-domain"], "server/crates/integrations": ["lms-domain"],
  "scorm/package": ["lms-domain"], "server/crates/api": ["lms-domain", "lms-store", "lms-integrations", "lms-scorm"],
};
for (const [dir, ok] of Object.entries(ALLOW)) {
  const f = `${dir}/Cargo.toml`;
  if (!existsSync(at(f))) { E.push(`ST02 ${f}: thiếu`); continue; }
  const t = readFileSync(at(f), "utf8");
  for (const [, d] of t.matchAll(/^(lms-[a-z]+)\b/gm)) if (!ok.includes(d)) E.push(`ST02 ${f}: không được phụ thuộc ${d}`);
  if (dir.endsWith("domain") && /^(axum|sqlx|tokio|reqwest|hyper)\b/m.test(t)) E.push(`ST03 ${f}: domain phải là luật thuần, không I/O`);
}
if (existsSync(at("server/crates")))
  for (const n of readdirSync(at("server/crates"))) if (!ALLOW[`server/crates/${n}`]) E.push(`ST02 server/crates/${n}: crate ngoài thiết kế`);

const files = ["server", "scorm", "web"].flatMap((d) => walk(d));
for (const f of files) {
  if (!/\.(rs|ts|tsx|css)$/.test(f)) continue;
  const t = readFileSync(at(f), "utf8"), n = t.split("\n").length;
  if (n > 400) E.push(`ST04 ${f}: ${n} dòng, tối đa 400`);
  if (f.endsWith(".rs")) {
    if (f.startsWith("server/crates/api/src") && /\bsqlx::(query|query_as|query_scalar|raw_sql)\b/.test(t)) E.push(`ST05 ${f}: SQL phải nằm trong crate store`);
    const live = t.split(/#\[cfg\(test\)\]/)[0];
    if (!/\/tests\//.test(f)) live.split("\n").forEach((l, i) => { if (/\.unwrap\(\)/.test(l) && !/^\s*\/\//.test(l)) E.push(`ST06 ${f}:${i + 1}: unwrap() ngoài test`); });
    if (/format!\s*\(\s*r?#?"[^"]*\b(select|insert|update|delete)\b/i.test(live)) E.push(`ST07 ${f}: không ghép chuỗi SQL`);
  }
  if (/^web\/src\/.*\.tsx?$/.test(f)) {
    const me = f.match(/^web\/src\/(app|features\/[^/]+|shared)/)?.[1];
    if (!me && !/^web\/src\/(main\.tsx|vite-env\.d\.ts)$/.test(f)) E.push(`ST08 ${f}: chỉ được nằm trong app, features hoặc shared`);
    for (const [, spec] of t.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)) {
      if (/^\.\.\/\.\.\//.test(spec)) E.push(`ST09 ${f}: dùng @/ thay cho ${spec}`);
      const to = spec.match(/^@\/(app|features\/[^/]+|shared)/)?.[1];
      if (!to || !me) continue;
      if (me === "shared" && to !== "shared") E.push(`ST10 ${f}: shared không được dùng ${to}`);
      if (me.startsWith("features/") && to !== me && to !== "shared") E.push(`ST10 ${f}: ${me} không được dùng ${to}`);
    }
  }
  if (/postMessage\([^)]*["']\*["']/.test(t)) E.push(`ST11 ${f}: postMessage phải nêu origin cụ thể`);
}
process.exit(report("Cấu trúc", E));
