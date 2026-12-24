import { execFileSync } from "node:child_process";

/** Chạy SQL trên database của bài test, trả các dòng cách nhau bằng xuống dòng. */
export function sql(text: string): string {
  return execFileSync("psql", ["-qXAt", "-v", "ON_ERROR_STOP=1", "-d", "lms_e2e", "-c", text], { encoding: "utf8" }).trim();
}
