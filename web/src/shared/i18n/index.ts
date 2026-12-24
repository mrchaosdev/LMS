import { useSyncExternalStore } from "react";
import { en } from "./en";
import { vi } from "./vi";

export type Key = keyof typeof vi;
/** Thiếu khóa ở một ngôn ngữ là lỗi biên dịch. */
export type Messages = Record<Key, string>;
export type Lang = "vi" | "en";

const table: Record<Lang, Messages> = { vi, en };
const listeners = new Set<() => void>();

let lang: Lang = /(?:^|;\s*)lang=en(?:;|$)/.test(document.cookie) ? "en" : "vi";

function apply() {
  document.documentElement.lang = lang;
  document.title = table[lang]["app.name"];
}
apply();

export const getLang = () => lang;

export function setLang(next: Lang) {
  lang = next;
  document.cookie = `lang=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
  apply();
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => void listeners.delete(notify);
}

/** Gọi trong component để vẽ lại khi đổi ngôn ngữ. */
export const useLang = () => useSyncExternalStore(subscribe, getLang);

export function t(key: Key, vars: Record<string, string | number> = {}): string {
  return table[lang][key].replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ""));
}

export const formatTime = (iso: string) =>
  new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));

/** Ngày theo giờ Việt Nam. Nhận cả chuỗi ngày "2027-01-12" lẫn mốc thời gian. */
export const formatDate = (iso: string) =>
  new Intl.DateTimeFormat(lang === "vi" ? "vi" : "en-GB", { dateStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));

/** Ngày hôm nay ở Việt Nam, dạng YYYY-MM-DD. */
export const todayInVietnam = (at = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(at);
