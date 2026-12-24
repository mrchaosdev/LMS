import { t } from "@/shared/i18n";
import type { ClassDetail } from "@/shared/lib/types";
import { KindIcon } from "@/shared/ui/EvidenceTag";
import { SessionList } from "@/shared/ui/SessionList";

export function InfoTab({ detail }: { detail: ClassDetail }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
      <section aria-labelledby="sessions">
        <h2 id="sessions" className="pb-2 text-section">
          {t("cls.info.sessions")}
        </h2>
        {detail.sessions.length ? <SessionList sessions={detail.sessions} /> : <p className="text-muted">{t("cls.info.noSessions")}</p>}
      </section>
      <div className="grid gap-8">
        <section aria-labelledby="criteria">
          <h2 id="criteria" className="pb-2 text-section">
            {t("cls.info.criteria")}
          </h2>
          <ul>
            {[...detail.criteria]
              .sort((a, b) => a.position - b.position)
              .map((c) => (
                <li key={c.id} className="flex items-center gap-3 border-t border-line py-2">
                  <KindIcon kind={c.kind} />
                  <span className="break-words">
                    {c.label}
                    {!c.required && <span className="block text-table text-muted">{t("crit.optional")}</span>}
                  </span>
                </li>
              ))}
          </ul>
        </section>
        <section aria-labelledby="staff">
          <h2 id="staff" className="pb-2 text-section">
            {t("cls.info.staff")}
          </h2>
          <ul>
            {detail.staff.map((s) => (
              <li key={`${s.fullName}-${s.role}`} className="border-t border-line py-2 break-words">
                <b>{s.fullName}</b>, {t(`role.${s.role}`).toLocaleLowerCase()}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
