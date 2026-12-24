import { execFileSync } from "node:child_process";

/** Chạy SQL trên database của bài test, trả các dòng cách nhau bằng xuống dòng. */
export function sql(text: string): string {
  // Đưa SQL qua stdin: tham số dòng lệnh trên Windows làm mất dấu tiếng Việt.
  return execFileSync("psql", ["-qXAt", "-v", "ON_ERROR_STOP=1", "-d", "lms_e2e", "-f", "-"], {
    encoding: "utf8", input: text, env: { ...process.env, PGCLIENTENCODING: "UTF8" },
  }).trim();
}
