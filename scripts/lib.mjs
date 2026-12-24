import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = process.env.LMS_ROOT ? resolve(process.env.LMS_ROOT) : resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const at = (...p) => join(ROOT, ...p);
export const readJson = (p) => JSON.parse(readFileSync(at(p), "utf8"));
const STATE = ".phase.json";
export const loadState = () =>
  existsSync(at(STATE)) ? readJson(STATE) : { phase: "GD0", step: "contract", done: [], results: {}, retested: [], finished: [] };
export const saveState = (s) => writeFileSync(at(STATE), JSON.stringify(s, null, 2) + "\n");

const SKIP = new Set(["node_modules", "target", "dist", ".git", "reports"]);
export function walk(dir, out = []) {
  if (!existsSync(at(dir))) return out;
  for (const n of readdirSync(at(dir))) {
    if (SKIP.has(n)) continue;
    const p = join(dir, n);
    if (statSync(at(p)).isDirectory()) walk(p, out);
    else out.push(p.split(sep).join("/"));
  }
  return out;
}
export const rel = (p) => relative(ROOT, resolve(ROOT, p)).split(sep).join("/");
export function report(name, errors) {
  if (!errors.length) return console.log(`${name}: đạt`), 0;
  console.error(`${name}: ${errors.length} lỗi`);
  errors.slice(0, 40).forEach((e) => console.error("  " + e));
  if (errors.length > 40) console.error(`  ... còn ${errors.length - 40} lỗi`);
  return 1;
}
