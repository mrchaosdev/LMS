import { Link } from "react-router";
import { formatTime, t } from "@/shared/i18n";
import type { SubmissionRow } from "@/shared/lib/work";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { StatusTag } from "@/shared/ui/StatusTag";

export const rowTone = (r: Pick<SubmissionRow, "state" | "passed">) => (r.state === "submitted" ? "wait" : r.state === "returned" ? "neutral" : r.passed ? "ok" : "bad");
export const rowState = (r: Pick<SubmissionRow, "state" | "passed">) => (r.state === "graded" ? (r.passed ? "passed" : "failed") : r.state);

export function SubmissionsTab({ classId }: { classId: string }) {
  const list = useList<SubmissionRow>(["class-submissions", classId], `/classes/${classId}/submissions`, { filters: ["q", "state"] });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <SearchField label={t("mark.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
        </div>
        <div className="min-w-0 basis-52">
          <Select
            label={t("mark.state")}
            value={list.value("state")}
            onChange={(e) => list.setFilter({ state: e.target.value })}
            options={[["", t("catalog.all")], ...(["submitted", "returned", "graded"] as const).map((s): [string, string] => [s, t(`mark.filter.${s}`)])]}
          />
        </div>
      </div>
      {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
      {!list.rows ? (
        !list.error && <Loading rows={5} />
      ) : list.total === 0 ? (
        list.filtered ? (
          <EmptyState title={t("list.none")} action={<Button onClick={() => list.setFilter({ q: null, state: null })}>{t("list.clear")}</Button>} />
        ) : (
          <EmptyState title={t("mark.empty")} hint={t("mark.emptyHint")} />
        )
      ) : (
        <ListFrame list={list}>
          <ul className="border-t-2 border-ink">
            {list.rows.map((r) => (
              <li key={r.id} className="relative flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-paper px-4 py-3 hover:bg-selected">
                <span className="min-w-0 flex-1 basis-56">
                  <Link to={`/lop/${classId}/bai-nop/${r.id}`} className="font-bold break-words underline-offset-4 after:absolute after:inset-0 hover:underline">
                    {r.fullName}
                  </Link>
                  <span className="block text-table break-words text-muted">
                    {r.assignmentTitle}. {t("sub.attempt", { n: r.number })}
                  </span>
                </span>
                <span className="text-table">
                  {t("sub.sentAt", { time: formatTime(r.submittedAt) })}
                  {r.late && <b className="ml-2 text-wait">{t("sub.lateTag")}</b>}
                </span>
                {r.points !== null && <b className="tabular-nums">{t("sub.points", { n: r.points, max: r.maxPoints })}</b>}
                <StatusTag tone={rowTone(r)}>{t(`sub.state.${rowState(r)}`)}</StatusTag>
              </li>
            ))}
          </ul>
        </ListFrame>
      )}
      <Pager list={list} />
    </div>
  );
}
