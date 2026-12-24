import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatTime, t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import type { FailedJob } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { DataTable, type Column } from "@/shared/ui/DataTable";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Pager } from "@/shared/ui/Pager";

export function JobsPage() {
  const client = useQueryClient();
  const list = useList<FailedJob>(["admin", "jobs"], "/admin/jobs");
  const retry = useMutation({
    mutationFn: (job: FailedJob) => api(`/admin/jobs/${job.id}/retry`, { method: "POST" }),
    onSettled: () => void client.invalidateQueries({ queryKey: ["admin"] }),
  });
  const columns: Column<FailedJob>[] = [
    { key: "kind", header: t("admin.jobs.kind"), cell: (j) => j.kind },
    { key: "to", header: t("admin.jobs.to"), cell: (j) => j.recipient ?? "" },
    { key: "error", header: t("admin.jobs.error"), cell: (j) => <span className="break-all">{j.error}</span> },
    { key: "tries", header: t("admin.jobs.tries"), cell: (j) => j.tries },
    { key: "at", header: t("admin.jobs.at"), cell: (j) => formatTime(j.runAt) },
    {
      key: "retry",
      header: t("admin.jobs.retry"),
      cell: (j) => (
        <Button disabled={retry.isPending && retry.variables?.id === j.id} onClick={() => retry.mutate(j)}>
          {t("admin.jobs.retry")}
        </Button>
      ),
    },
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <p role="status" className={retry.isSuccess ? "font-semibold text-ok" : "sr-only"}>
        {retry.isSuccess ? t("admin.jobs.retried", { kind: retry.variables.kind }) : ""}
      </p>
      {retry.error && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(retry.error)}
        </p>
      )}
      <ListFrame list={list}>
        <DataTable
          label={t("admin.jobs.title")}
          columns={columns}
          rows={list.rows}
          rowKey={(j) => String(j.id)}
          error={list.error}
          onRetry={list.refetch}
          empty={{ title: t("admin.jobs.empty"), hint: t("admin.jobs.emptyHint") }}
        />
      </ListFrame>
      <Pager list={list} />
    </div>
  );
}
