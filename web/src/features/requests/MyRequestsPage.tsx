import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { formatDate, t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import { useList } from "@/shared/lib/useList";
import type { LearnerRequest } from "@/shared/lib/work";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { StatusTag } from "@/shared/ui/StatusTag";

const TONE = { open: "wait", accepted: "ok", rejected: "bad", cancelled: "neutral" } as const;

export function MyRequestsPage() {
  const client = useQueryClient();
  const list = useList<LearnerRequest>(["my-requests"], "/me/requests");
  const [asking, setAsking] = useState<LearnerRequest | null>(null);
  const cancel = useMutation({
    mutationFn: (id: string) => api(`/requests/${id}`, { method: "DELETE" }),
    onSettled: () => client.invalidateQueries({ queryKey: ["my-requests"] }),
    onSuccess: () => setAsking(null),
  });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <p className="max-w-[70ch] text-muted">{t("myreq.intro")}</p>
      {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
      {!list.rows ? (
        !list.error && <Loading rows={4} />
      ) : list.total === 0 ? (
        <EmptyState title={t("myreq.empty")} hint={t("myreq.emptyHint")} />
      ) : (
        <ListFrame list={list}>
          <ul className="border-t-2 border-ink">
            {list.rows.map((r) => (
              <li key={r.id} className="grid grid-cols-[minmax(0,1fr)] gap-2 border-b border-line bg-paper p-4 md:grid-cols-[minmax(0,1fr)_auto]">
                <div className="grid min-w-0 gap-1">
                  <h2 className="font-bold break-words">
                    {t(`req.kind.${r.kind}`)}: {r.subject}
                  </h2>
                  <p className="text-table break-words text-muted">
                    {r.classTitle}. {t("myreq.sentAt", { date: formatDate(r.createdAt) })}
                    {r.state === "open" ? `. ${t("myreq.due", { date: formatDate(r.dueAt) })}` : r.handledAt ? `. ${t("myreq.handled", { date: formatDate(r.handledAt) })}` : ""}
                  </p>
                  <p className="max-w-[70ch] break-words whitespace-pre-wrap">{r.reason}</p>
                  {r.wantedName && <p className="break-words">{t("req.wanted", { name: r.wantedName })}</p>}
                  {r.response && (
                    <p className="max-w-[70ch] border-l-8 border-signal pl-3 break-words whitespace-pre-wrap">
                      <b className="block">{t("myreq.response")}</b>
                      {r.response}
                    </p>
                  )}
                </div>
                <div className="grid content-start justify-items-start gap-2 md:justify-items-end">
                  <StatusTag tone={TONE[r.state]}>{t(`req.state.${r.state}`)}</StatusTag>
                  {r.state === "open" && (
                    <Button
                      onClick={() => {
                        cancel.reset();
                        setAsking(r);
                      }}
                    >
                      {t("myreq.cancel")}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </ListFrame>
      )}
      <Pager list={list} />
      {asking && (
        <Dialog open onClose={() => setAsking(null)} title={t("myreq.cancelAsk")} description={`${t(`req.kind.${asking.kind}`)}: ${asking.subject}`}>
          <div className="grid gap-3">
            <ErrorLine error={cancel.error} />
            <div className="flex flex-wrap gap-2">
              <Button look="primary" disabled={cancel.isPending} onClick={() => cancel.mutate(asking.id)}>
                {t("myreq.cancel")}
              </Button>
              <Button onClick={() => setAsking(null)}>{t("reason.keep")}</Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
