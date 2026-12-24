import { Link } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import { useList } from "@/shared/lib/useList";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { StatusTag } from "@/shared/ui/StatusTag";

type Item = { submissionId: string; assignmentTitle: string; classTitle: string; assignedAt: string; done: boolean };

export function PeerListPage() {
  const list = useList<Item>(["peer-reviews"], "/me/peer-reviews");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <p className="max-w-[70ch] text-muted">{t("peer.intro")}</p>
      {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
      {!list.rows ? (
        !list.error && <Loading rows={4} />
      ) : list.total === 0 ? (
        <EmptyState title={t("peer.empty")} hint={t("peer.emptyHint")} />
      ) : (
        <ListFrame list={list}>
          <ul className="border-t-2 border-ink">
            {list.rows.map((item, i) => (
              <li key={item.submissionId} className="relative flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-paper px-4 py-3 hover:bg-selected">
                <span className="min-w-0 flex-1 basis-56">
                  <Link to={`/nhan-xet/${item.submissionId}`} className="font-bold break-words underline-offset-4 after:absolute after:inset-0 hover:underline">
                    {t("peer.row", { title: item.assignmentTitle, n: (list.page - 1) * list.pageSize + i + 1 })}
                  </Link>
                  <span className="block text-table break-words text-muted">
                    {item.classTitle}. {t("peer.assigned", { date: formatDate(item.assignedAt) })}
                  </span>
                </span>
                <StatusTag tone={item.done ? "ok" : "wait"}>{t(item.done ? "peer.done" : "peer.todo")}</StatusTag>
              </li>
            ))}
          </ul>
        </ListFrame>
      )}
      <Pager list={list} />
    </div>
  );
}
