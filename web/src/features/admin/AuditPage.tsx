import { formatTime, t, type Key } from "@/shared/i18n";
import type { AuditEntry } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { DataTable, type Column } from "@/shared/ui/DataTable";
import { ExportButton } from "@/shared/ui/ExportButton";
import { Field } from "@/shared/ui/Field";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";

const ACTIONS = [
  "user.created", "user.roles_changed", "user.mfa_enabled", "user.mfa_reset", "user.password_set", "class.created",
  "class.enrolled", "attempt.graded", "evidence.exempted", "enrollment.extended", "certificate.withdrawn",
] as const;

/** Việc máy chủ mới thêm mà chưa có tên tiếng Việt thì giữ nguyên mã. */
const actionName = (action: string) => (ACTIONS.some((a) => a === action) ? t(`admin.act.${action}` as Key) : action);

export function AuditPage() {
  const list = useList<AuditEntry>(["admin", "audit"], "/admin/audit", { filters: ["q", "action", "from", "to"] });
  const columns: Column<AuditEntry>[] = [
    { key: "at", header: t("admin.audit.at"), cell: (e) => formatTime(e.at) },
    { key: "actor", header: t("admin.audit.actor"), cell: (e) => e.actorName ?? t("admin.audit.system") },
    { key: "action", header: t("admin.audit.action"), cell: (e) => actionName(e.action) },
    {
      key: "entity",
      header: t("admin.audit.entity"),
      cell: (e) => (
        <span className="break-all" title={e.entityId}>
          {e.entity} {e.entityId.slice(0, 8)}
        </span>
      ),
    },
    {
      key: "detail",
      header: t("admin.audit.detail"),
      cell: (e) => (
        <span className="break-words">
          {Object.entries(e.detail)
            .map(([name, value]) => `${name}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`)
            .join("; ")}
        </span>
      ),
    },
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <SearchField label={t("admin.audit.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
        </div>
        <div className="basis-52">
          <Select
            label={t("admin.audit.action")}
            value={list.value("action")}
            onChange={(e) => list.setFilter({ action: e.target.value })}
            options={[["", t("admin.audit.all")], ...ACTIONS.map((a): [string, string] => [a, actionName(a)])]}
          />
        </div>
        <Field label={t("admin.audit.from")} type="date" value={list.value("from")} onChange={(e) => list.setFilter({ from: e.target.value })} />
        <Field label={t("admin.audit.to")} type="date" min={list.value("from")} value={list.value("to")} onChange={(e) => list.setFilter({ to: e.target.value })} />
        <ExportButton path="/admin/audit.xlsx" params={{ q: list.value("q"), action: list.value("action"), from: list.value("from"), to: list.value("to") }} fileName="nhat-ky.xlsx" />
      </div>
      <ListFrame list={list}>
        <DataTable
          label={t("admin.audit.title")}
          columns={columns}
          rows={list.rows}
          rowKey={(e) => String(e.id)}
          error={list.error}
          onRetry={list.refetch}
          empty={
            list.filtered
              ? { title: t("list.none"), action: <Button onClick={() => list.setFilter({ q: null, action: null, from: null, to: null })}>{t("list.clear")}</Button> }
              : { title: t("admin.audit.empty"), hint: t("admin.audit.emptyHint") }
          }
        />
      </ListFrame>
      <Pager list={list} />
    </div>
  );
}
