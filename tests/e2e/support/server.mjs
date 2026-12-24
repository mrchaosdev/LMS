// Dựng môi trường test đầu cuối: database riêng, dữ liệu mẫu, máy chủ API, trang web.
// Playwright gọi file này qua webServer; dùng biến PG* của môi trường.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "vite";
import { seedLearning } from "./learning.mjs";
import { zip, zipFolder } from "./zip.mjs";

export const DB = "lms_e2e";
const root = resolve(import.meta.dirname, "../../..");
// Trên Windows psql mặc định đọc tệp theo WIN1252, làm hỏng tiếng Việt.
const env = { ...process.env, PGDATABASE: DB, PGCLIENTENCODING: "UTF8" };
const psql = (...a) => execFileSync("psql", ["-qX", "-v", "ON_ERROR_STOP=1", ...a], { cwd: root, env, stdio: ["ignore", "ignore", "inherit"] });
const adm = (sql) => execFileSync("psql", ["-qX", "-d", "postgres", "-c", sql], { env, stdio: ["ignore", "ignore", "inherit"] });
const shell = (cmd) => execFileSync(cmd, { cwd: root, shell: true, stdio: ["ignore", "ignore", "inherit"] });

adm(`drop database if exists ${DB} with (force)`);
adm(`create database ${DB}`);
for (const f of readdirSync(join(root, "server/migrations")).filter((f) => f.endsWith(".sql")).sort()) psql("-f", `server/migrations/${f}`);
psql("-f", "tests/fixtures/base.sql");

shell("cargo build -p lms-api --quiet");
shell("npm run --silent build -w scorm/player");

const storage = mkdtempSync(join(tmpdir(), "lms-e2e-"));
const { PGUSER = "lms", PGPASSWORD = "", PGHOST = "127.0.0.1", PGPORT = "5432" } = process.env;
const children = [];
function api(port, contentPort, appOrigin) {
  const c = spawn(join(root, "target/debug", process.platform === "win32" ? "lms-api.exe" : "lms-api"), {
    cwd: root, stdio: ["ignore", "ignore", "inherit"],
    env: {
      ...process.env, RUST_LOG: "warn",
      DATABASE_URL: `postgres://${PGUSER}:${encodeURIComponent(PGPASSWORD)}@${PGHOST}:${PGPORT}/${DB}`,
      LMS_LISTEN: `127.0.0.1:${port}`, LMS_CONTENT_LISTEN: `127.0.0.1:${contentPort}`,
      LMS_APP_ORIGIN: appOrigin, LMS_CONTENT_ORIGIN: `http://localhost:${contentPort}`,
      LMS_LINK_KEY: "0f".repeat(32), LMS_SECRET_KEY: "1e".repeat(32), LMS_MAIL_DIR: join(storage, "_mail"), LMS_STORAGE_DIR: storage, LMS_PLAYER_DIR: join(root, "scorm/player/dist"),
    },
  });
  children.push(c);
}
async function page(configFile, webRoot, port, apiPort) {
  const s = await createServer({
    configFile, root: webRoot, logLevel: "error",
    server: { host: "127.0.0.1", port, strictPort: true, proxy: { "/api": `http://127.0.0.1:${apiPort}` }, fs: { allow: [root] } },
  });
  await s.listen();
}
/** Nhập gói SCORM mẫu qua API thật, rồi nạp dữ liệu lớp trỏ tới gói đó. */
async function seed(base, origin) {
  for (let i = 0; ; i++) {
    if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) break;
    if (i > 100) throw new Error("máy chủ API không lên");
    await new Promise((r) => setTimeout(r, 200));
  }
  const body = zip(zipFolder(join(root, "tests/fixtures/scorm-sample")));
  const r = await fetch(`${base}/api/scorm/packages`, { method: "POST", body, headers: { Origin: origin, "Content-Type": "application/zip", Cookie: "__Host-lms=e2e-owner" } });
  if (!r.ok) throw new Error(`nhập gói mẫu: ${r.status}`);
  const { id } = await r.json();
  for (const f of ["class.sql", "catalog.sql", "orders.sql", "authoring.sql"]) if (existsSync(join(root, "tests/fixtures", f))) psql("-v", `pkg=${id}`, "-f", `tests/fixtures/${f}`);
  await seedLearning(`${base}/api`, origin, psql);
}
function stop() {
  for (const c of children) c.kill();
  rmSync(storage, { recursive: true, force: true });
  process.exit(0);
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);

api(18080, 18081, "http://127.0.0.1:5174");
await page(false, join(root, "tests/e2e/host"), 5174, 18080);
api(18082, 18083, "http://127.0.0.1:5175");
await seed("http://127.0.0.1:18082", "http://127.0.0.1:5175");
await page(join(root, "web/vite.config.ts"), join(root, "web"), 5175, 18082);
