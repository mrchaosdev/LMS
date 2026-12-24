import { Link } from "react-router";
import { formatTime, t } from "@/shared/i18n";
import type { MyEnrollmentDetail } from "@/shared/lib/types";

const LOOK = { none: "text-muted", draft: "font-semibold text-wait", submitted: "text-muted", returned: "font-semibold text-bad", passed: "font-semibold text-ok", failed: "font-semibold text-bad" } as const;

export function Assignments({ detail }: { detail: MyEnrollmentDetail }) {
  if (detail.assignments.length === 0) return null;
  return (
    <section aria-labelledby="assignments">
      <h2 id="assignments" className="pb-1 text-section">
        {t("enr.assignments")}
      </h2>
      <ul className="bg-paper">
        {detail.assignments.map((a) => (
          <li key={a.id} className="relative flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-3 py-2 hover:bg-selected">
            <span className="min-w-0 flex-1 basis-56">
              <Link to={`/hoc/${detail.enrollmentId}/bai-nop/${a.id}`} className="font-semibold break-words underline-offset-4 after:absolute after:inset-0 hover:underline">
                {a.title}
              </Link>
              {a.dueAt && <span className="block text-table text-muted">{t("sub.due", { time: formatTime(a.dueAt) })}</span>}
            </span>
            <span className={`text-table ${LOOK[a.state]}`}>{t(`enr.assignment.${a.state}`)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
