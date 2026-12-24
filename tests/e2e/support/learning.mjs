// Nạp dữ liệu mẫu GĐ5: khóa trống, tải video và phụ đề qua API thật, rồi phần còn lại.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const fixtures = resolve(import.meta.dirname, "../../fixtures");
const COURSE = "47000000-0000-4000-8000-000000000001";

/** `psql(...tham số)` chạy trong thư mục gốc của dự án. */
export async function seedLearning(base, origin, psql) {
  psql("-f", "tests/fixtures/learning-course.sql");
  const upload = async (kind, name) => {
    const r = await fetch(`${base}/courses/${COURSE}/assets?kind=${kind}&name=${name}`, {
      method: "POST", body: readFileSync(join(fixtures, "video", name)),
      headers: { Origin: origin, Cookie: "__Host-lms=e2e-owner", "Content-Type": "application/octet-stream" },
    });
    if (!r.ok) throw new Error(`tải ${name}: ${r.status}`);
    return (await r.json()).id;
  };
  const vid = await upload("video", "phieu-khong-phu-hop.webm");
  const vtt = await upload("captions", "phieu-khong-phu-hop.vtt");
  psql("-v", `vid=${vid}`, "-v", `vtt=${vtt}`, "-f", "tests/fixtures/learning.sql");
}
