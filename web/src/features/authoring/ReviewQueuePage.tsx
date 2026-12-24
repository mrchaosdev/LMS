import { Link, useLocation } from "react-router";
import { formatTime, t } from "@/shared/i18n";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { DataTable, type Column } from "@/shared/ui/DataTable";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import type { ReviewItem } from "./types";

export function ReviewQueuePage() {
  const list = useList<ReviewItem>(["reviews"], "/course-reviews", { filters: ["q"] });
  const done = (useLocation().state as { done?: string } | null)?.done;
  const columns: Column<ReviewItem>[] = [
    {
      key: "course",
      header: t("crs.col.course"),
      cell: (r) => (
        <Link to={`/khoa/-/ban/${r.versionId}?tab=kiem`} className="inline-flex min-h-11 items-center font-semibold underline decoration-2 underline-offset-4">
          {r.courseTitle}
        </Link>
      ),
    },
    { key: "version", header: t("crs.col.version"), cell: (r) => `${r.courseCode}, ${t("crs.version", { n: r.number })}` },
    { key: "changes", header: t("queue.changes"), cell: (r) => <span className="line-clamp-2">{r.changes}</span> },
    { key: "by", header: t("queue.by"), cell: (r) => r.submittedBy },
    { key: "at", header: t("queue.at"), cell: (r) => formatTime(r.submittedAt) },
    { key: "open", header: t("queue.comments"), cell: (r) => String(r.openComments) },
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <p role="status" className={done ? "border-l-8 border-ok bg-paper p-3 font-semibold break-words" : "sr-only"}>
        {done}
      </p>
      <div className="max-w-md">
        <SearchField label={t("crs.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
      </div>
      <ListFrame list={list}>
        <DataTable
          label={t("nav.reviews")}
          columns={columns}
          rows={list.rows}
          rowKey={(r) => r.versionId}
          error={list.error}
          onRetry={list.refetch}
          empty={
            list.filtered
              ? { title: t("list.none"), action: <Button onClick={() => list.setFilter({ q: null })}>{t("list.clear")}</Button> }
              : { title: t("queue.empty"), hint: t("queue.emptyHint") }
          }
        />
      </ListFrame>
      <Pager list={list} />
    </div>
  );
}
