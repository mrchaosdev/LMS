import { Link, useLocation } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import { useList } from "@/shared/lib/useList";
import { REQUEST_KINDS, REQUEST_STATES, type RequestRow } from "@/shared/lib/work";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { StatusTag } from "@/shared/ui/StatusTag";

export function RequestQueuePage() {
  const location = useLocation();
  // Mặc định là việc đang chờ; "tất cả" phải chọn rõ.
  const list = useList<RequestRow>(["requests"], "/requests", { filters: ["q", "kind", "state", "classId"] });
  const done = (location.state as { done?: string } | null)?.done;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {done && (
        <p role="status" className="border-l-8 border-ok bg-paper p-3 font-semibold break-words">
          {done}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <SearchField label={t("queue.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
        </div>
        <div className="min-w-0 basis-52">
          <Select label={t("queue.kind")} value={list.value("kind")} onChange={(e) => list.setFilter({ kind: e.target.value })} options={[["", t("catalog.all")], ...REQUEST_KINDS.map((k): [string, string] => [k, t(`req.kind.${k}`)])]} />
        </div>
        <div className="min-w-0 basis-44">
          <Select label={t("queue.state")} value={list.value("state")} onChange={(e) => list.setFilter({ state: e.target.value })} options={[["", t("catalog.all")], ...REQUEST_STATES.map((s): [string, string] => [s, t(`req.state.${s}`)])]} />
        </div>
      </div>
      {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
      {!list.rows ? (
        !list.error && <Loading rows={5} />
      ) : list.total === 0 ? (
        list.filtered ? (
          <EmptyState title={t("list.none")} action={<Button onClick={() => list.setFilter({ q: null, kind: null, state: null, classId: null })}>{t("list.clear")}</Button>} />
        ) : (
          <EmptyState title={t("reqq.empty")} hint={t("reqq.emptyHint")} />
        )
      ) : (
        <ListFrame list={list}>
          <ul className="border-t-2 border-ink">
            {list.rows.map((r) => (
              <li key={r.id} className={`relative grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-1 border-b border-line bg-paper px-4 py-3 hover:bg-selected md:grid-cols-[minmax(0,1fr)_minmax(0,220px)] ${r.overdue ? "border-l-12 border-l-bad" : ""}`}>
                <div className="min-w-0">
                  <Link to={`/xu-ly-yeu-cau/${r.id}`} state={{ back: location.search }} className="font-bold break-words underline-offset-4 after:absolute after:inset-0 hover:underline">
                    {r.fullName}
                  </Link>
                  <p className="break-words">
                    {t(`req.kind.${r.kind}`)}: {r.subject}
                  </p>
                  <p className="text-table break-words text-muted">{r.classTitle}</p>
                </div>
                <div className="grid content-center justify-items-start gap-1 md:justify-items-end">
                  {r.overdue ? (
                    <StatusTag tone="bad">{t("queue.overdue", { date: formatDate(r.dueAt) })}</StatusTag>
                  ) : r.state === "open" ? (
                    <span className="font-semibold">{t("queue.due", { date: formatDate(r.dueAt) })}</span>
                  ) : (
                    <StatusTag tone={r.state === "accepted" ? "ok" : r.state === "rejected" ? "bad" : "neutral"}>{t(`req.state.${r.state}`)}</StatusTag>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </ListFrame>
      )}
      <Pager list={list} />
    </div>
  );
}
