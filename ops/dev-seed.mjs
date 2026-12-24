// Dựng lại database dev và nạp lớp mẫu. Chỉ dùng trên máy phát triển.
// 1) node ops/dev-seed.mjs reset     tạo lại database trong DATABASE_URL, tên phải kết thúc bằng _dev
// 2) chạy API
// 3) node ops/dev-seed.mjs accounts  nhập gói SCORM, nạp lớp, đặt mật khẩu ngẫu nhiên hoặc giữ mật khẩu cũ, ghi vào .dev-login (không commit)
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { seedLearning } from "../tests/e2e/support/learning.mjs";
import { zip, zipFolder } from "../tests/e2e/support/zip.mjs";

const root = resolve(import.meta.dirname, "..");
const url = new URL(process.env.DATABASE_URL);
const name = url.pathname.slice(1);
if (!name.endsWith("_dev") || !["127.0.0.1", "localhost"].includes(url.hostname)) throw new Error("chỉ chạy với database *_dev trên máy này");
const env = { ...process.env, PGHOST: url.hostname, PGPORT: url.port, PGUSER: decodeURIComponent(url.username), PGPASSWORD: decodeURIComponent(url.password), PGCLIENTENCODING: "UTF8" };
const psql = (db, args, input) => execFileSync("psql", ["-qX", "-v", "ON_ERROR_STOP=1", "-d", db, ...args], { cwd: root, env, input, stdio: ["pipe", "ignore", "inherit"] });

if (process.argv[2] === "reset") {
  psql("postgres", ["-c", `drop database if exists "${name}" with (force)`]);
  psql("postgres", ["-c", `create database "${name}"`]);
  for (const f of readdirSync(join(root, "server/migrations")).filter((f) => f.endsWith(".sql")).sort()) psql(name, ["-f", `server/migrations/${f}`]);
  psql(name, ["-f", "tests/fixtures/base.sql"]);
} else if (process.argv[2] === "accounts") {
  const base = `http://${process.env.LMS_LISTEN}/api`;
  const headers = { Origin: process.env.LMS_APP_ORIGIN, Cookie: "__Host-lms=e2e-owner" };
  const body = zip(zipFolder(join(root, "tests/fixtures/lesson-bang-chung")));
  const pkg = await fetch(`${base}/scorm/packages`, { method: "POST", body, headers: { ...headers, "Content-Type": "application/zip" } });
  if (!pkg.ok) throw new Error(`nhập gói mẫu: ${pkg.status}`);
  const { id } = await pkg.json();
  for (const f of ["class.sql", "catalog.sql", "orders.sql", "authoring.sql"]) if (existsSync(join(root, "tests/fixtures", f))) psql(name, ["-v", `pkg=${id}`, "-f", `tests/fixtures/${f}`]);
  await seedLearning(base, headers.Origin, (...a) => psql(name, a));
  // Phiên có token đoán được chỉ dành cho test tự động.
  psql(name, ["-c", "delete from sessions"]);
  // Nạp lại thì giữ mật khẩu cũ.
  const login = join(root, ".dev-login");
  const password = (existsSync(login) && /: (\S+-dev)$/m.exec(readFileSync(login, "utf8"))?.[1]) || randomBytes(9).toString("base64url") + "-dev";
  const people = ["dieu-phoi", "giang-vien", "quan-tri", "hoc-vien-1", "hoc-vien-2", "tai-chinh", "chu-khoa", "nguoi-duyet"].map((p) => `${p}@example.test`).concat("nhan-su@thep.example.test", "nhan-su@thucpham.example.test");
  for (const email of people) {
    const token = randomBytes(32).toString("base64url");
    const hash = createHash("sha256").update(token).digest("hex");
    psql(name, ["-f", "-"], `insert into password_tokens(token_hash,user_id,expires_at) select '\\x${hash}', id, now()+interval '5 minutes' from users where email='${email}';`);
    const r = await fetch(`${base}/auth/password/reset`, { method: "POST", headers: { Origin: headers.Origin, "Content-Type": "application/json" }, body: JSON.stringify({ token, password }) });
    if (!r.ok) throw new Error(`đặt mật khẩu ${email}: ${r.status}`);
  }
  writeFileSync(login, `Mật khẩu chung cho bản dev: ${password}\n${people.join("\n")}\n`);
  console.log("Đã ghi .dev-login");
} else throw new Error("dùng: reset | accounts");
