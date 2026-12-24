import type { Browser, BrowserContextOptions, Page } from "@playwright/test";
import { sql } from "./db";

export const APP = "http://127.0.0.1:5175";
export const CLASS = "37000000-0000-4000-8000-000000000001";
export const LESSON = "33000000-0000-4000-8000-000000000001";
export const EXAM = "35000000-0000-4000-8000-000000000001";
export const CRITERION = { practical: "34000000-0000-4000-8000-000000000003", manual: "34000000-0000-4000-8000-000000000005" };
/** Đáp án đúng của đề mẫu, theo số cuối của mã câu hỏi. */
export const ANSWERS = ["a", "c", "b", "c", "abd", "b", "abd", "a", "b", "c"].map((v) => [...v]);

export const cookie = (token: string) => ({ Origin: APP, Cookie: `__Host-lms=${token}` });

export async function signedIn(browser: Browser, token: string, options: BrowserContextOptions = {}): Promise<Page> {
  const context = await browser.newContext({ baseURL: APP, locale: "vi-VN", timezoneId: "Asia/Ho_Chi_Minh", ...options });
  if (token) await context.addCookies([{ name: "__Host-lms", value: token, domain: "127.0.0.1", path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
  return context.newPage();
}
export function session(token: string, email: string) {
  sql(`insert into sessions(token_hash,user_id,expires_at) select sha256('${token}'), id, now()+interval '1 day' from users where email='${email}'`);
}
