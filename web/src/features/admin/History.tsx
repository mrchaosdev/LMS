import { Link } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import type { AdminEnrollment } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Meter } from "@/shared/ui/Meter";
import { Pager } from "@/shared/ui/Pager";

const LINK = "inline-flex min-h-11 items-center underline underline-offset-4";

export function History({ userId }: { userId: string }) {
  const list = useList<AdminEnrollment>(["admin", "history", userId], `/admin/users/${userId}/enrollments`, { prefix: "h" });
  return (
    <section aria-labelledby="history" className="border-t-2 border-ink pt-3">
      <h3 id="history">{t("admin.history")}</h3>
      {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
      {!list.rows && !list.error && <Loading rows={2} />}
      {list.data?.total === 0 && <p className="text-muted">{t("admin.history.empty")}</p>}
      <ListFrame list={list}>
        <ul>
          {list.rows?.map((e) => (
            <li key={e.enrollmentId} className="grid gap-1 border-b border-line py-3">
              <Link to={`/lop/${e.classId}`} className={`${LINK} font-semibold break-words`}>
                {e.classTitle}
              </Link>
              <p className="text-table text-muted">
                {e.classCode}, {formatDate(e.startsOn)}
              </p>
              <Meter value={e.done} max={e.total} />
              <p className="text-table">{e.released ? t("admin.history.released") : t("admin.history.progress", { done: e.done, total: e.total })}</p>
              {e.certificateCode && (
                <Link to={`/chung-chi/${e.certificateCode}`} className={LINK}>
                  {t("admin.history.cert")}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </ListFrame>
      <Pager list={list} />
    </section>
  );
}
