import { t } from "@/shared/i18n";

export type EnrollResult = { added: number; already: number; blocked: { email: string; missing: string[] }[] };

/** Người chưa đạt khóa tiên quyết: ai, còn thiếu khóa nào. */
export function BlockedList({ blocked }: { blocked: EnrollResult["blocked"] }) {
  if (blocked.length === 0) return null;
  return (
    <div className="grid gap-1">
      <p className="font-semibold text-wait">{t("cls.blocked", { n: blocked.length })}</p>
      <ul className="border-t border-line">
        {blocked.map((b) => (
          <li key={b.email} className="border-b border-line py-1 break-words">
            <b className="break-all">{b.email}</b>
            <span className="block text-table">{t("cls.blockedMissing", { list: b.missing.join(", ") })}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
