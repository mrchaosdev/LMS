import { useQueries, useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { formatTime, t, todayInVietnam } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { ClassDetail, ClassSummary, Page } from "@/shared/lib/types";
import { buttonClass } from "@/shared/ui/Button";
import { classKey } from "./queries";

/** Việc trong ngày của giảng viên: buổi dạy hôm nay và bài chờ chấm. */
export function Today() {
  const today = todayInVietnam();
  const list = useQuery({ queryKey: ["classes", "today"], queryFn: ({ signal }) => api<Page<ClassSummary>>("/classes?pageSize=50", { signal }) });
  const teaching = (list.data?.items ?? []).filter((c) => c.myRoles.includes("instructor"));
  const running = teaching.filter((c) => c.startsOn <= today && c.endsOn >= today && c.kind === "scheduled").slice(0, 6);
  const details = useQueries({
    queries: running.map((c) => ({ queryKey: classKey(c.id), queryFn: () => api<ClassDetail>(`/classes/${c.id}`) })),
  });
  const grading = useQueries({
    queries: teaching.slice(0, 6).map((c) => ({ queryKey: ["grading", c.id, "today"], queryFn: () => api<Page<unknown>>(`/classes/${c.id}/grading`) })),
  });
  if (teaching.length === 0) return null;

  const sessions = details.flatMap((d) =>
    (d.data?.sessions ?? []).filter((s) => todayInVietnam(new Date(s.startsAt)) === today).map((s) => ({ session: s, item: d.data! })),
  );
  const waiting = teaching.slice(0, 6).flatMap((c, i) => (grading[i]?.data?.total ? [{ item: c, n: grading[i].data.total }] : []));
  const loading = details.some((d) => d.isPending) || grading.some((d) => d.isPending);

  return (
    <section aria-labelledby="today" className="rounded-dialog bg-paper p-4">
      <h2 id="today" className="text-section">
        {t("cls.today")}
      </h2>
      {!loading && sessions.length === 0 && <p className="text-muted">{t("cls.today.none")}</p>}
      <ul className="grid justify-items-start gap-2 pt-2">
        {sessions.slice(0, 3).map(({ session, item }, i) => (
          <li key={`${item.id}-${session.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link to={`/lop/${item.id}?tab=diem-danh&buoi=${session.id}`} className={i === 0 ? buttonClass("primary") : "inline-flex min-h-11 items-center font-semibold underline underline-offset-4"}>
              {t("cls.today.attend", { title: item.title })}
            </Link>
            <span>
              {formatTime(session.startsAt)}
              {session.venue ? `, ${session.venue}` : ""}
            </span>
          </li>
        ))}
        {waiting.slice(0, 3).map(({ item, n }) => (
          <li key={item.id}>
            <Link to={`/lop/${item.id}?tab=cham-bai`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
              {t("cls.today.grade", { n, title: item.title })}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
