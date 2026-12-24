import { useEffect } from "react";
import { getLang, t } from "@/shared/i18n";

export const money = (vnd: number | null) =>
  vnd === null ? t("catalog.price.ask") : vnd === 0 ? t("catalog.price.free") : new Intl.NumberFormat(getLang() === "vi" ? "vi" : "en-GB", { style: "currency", currency: "VND" }).format(vnd);

const part = (iso: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(getLang() === "vi" ? "vi" : "en-GB", { ...options, timeZone: "UTC" }).format(new Date(iso));

/** Tên khóa không ngắt giữa chữ và số hiệu tiêu chuẩn. */
export const keep = (title: string) => title.replace(/n\u1ed9i b\u1ed9/g, "n\u1ed9i\u00a0b\u1ed9").replace(/(ISO|IATF|ISO\/IEC) (\d)/g, "$1\u00a0$2");

export const dayMonth = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
export const weekday = (iso: string) => part(iso, { weekday: "long" });
export const monthName = (yearMonth: string) => part(`${yearMonth}-01`, { month: "long", year: "numeric" });

/** "12/01 đến 14/01/2027". Một ngày thì chỉ hiện ngày đó. */
export const dates = (from: string, to: string) =>
  from.slice(0, 4) !== to.slice(0, 4)
    ? t("catalog.dates", { from: `${dayMonth(from)}/${from.slice(0, 4)}`, to: `${dayMonth(to)}/${to.slice(0, 4)}` })
    : from === to ? `${dayMonth(from)}/${from.slice(0, 4)}` : t("catalog.dates", { from: dayMonth(from), to: `${dayMonth(to)}/${to.slice(0, 4)}` });

export function duration(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return t("catalog.minutes", { m });
  return m ? t("catalog.hoursMinutes", { h, m }) : t("catalog.hours", { h });
}

export function useTitle(title: string | undefined) {
  useEffect(() => {
    if (!title) return;
    const before = document.title;
    document.title = `${title} | ${t("app.name")}`;
    return () => void (document.title = before);
  }, [title]);
}
