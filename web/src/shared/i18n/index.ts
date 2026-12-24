import { en } from "./en";
import { vi } from "./vi";

export type Key = keyof typeof vi;
/** Thiếu khóa ở một ngôn ngữ là lỗi biên dịch. */
export type Messages = Record<Key, string>;

const table: Record<"vi" | "en", Messages> = { vi, en };
const lang = document.documentElement.lang === "en" ? "en" : "vi";

export function t(key: Key, vars: Record<string, string | number> = {}): string {
  return table[lang][key].replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ""));
}
export const formatTime = (iso: string) =>
  new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));
