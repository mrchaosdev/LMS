import { useSearchParams } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import type { AdminCertificate } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { CertificateActions } from "@/shared/ui/CertificateActions";
import { DataTable, type Column } from "@/shared/ui/DataTable";
import { ExportButton } from "@/shared/ui/ExportButton";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { StatusTag } from "@/shared/ui/StatusTag";

const TONE = { valid: "ok", withdrawn: "bad", replaced: "wait" } as const;
const STATUSES = ["valid", "withdrawn", "replaced"] as const;

export function CertificatesPage() {
  const [params, setParams] = useSearchParams();
  const list = useList<AdminCertificate>(["admin", "certificates"], "/admin/certificates", { filters: ["q", "status"] });
  const picked = params.get("cc") ?? undefined;
  const selected = list.rows?.find((c) => c.publicCode === picked);
  const columns: Column<AdminCertificate>[] = [
    { key: "name", header: t("admin.cert.holder"), cell: (c) => c.fullName },
    { key: "course", header: t("admin.cert.course"), cell: (c) => `${c.courseTitle}, ${c.classCode}` },
    { key: "issued", header: t("admin.cert.issued"), cell: (c) => formatDate(c.issuedAt) },
    {
      key: "status",
      header: t("admin.cert.status"),
      cell: (c) => (
        <span className="grid justify-items-start gap-1">
          <StatusTag tone={TONE[c.status]}>{t(`admin.cert.${c.status}`)}</StatusTag>
          {c.statusReason && <span className="text-muted">{t("admin.cert.reason", { reason: c.statusReason })}</span>}
        </span>
      ),
    },
  ];
  const detail = selected && (
    <div className="grid gap-2">
      <p className="font-bold break-words">{selected.fullName}</p>
      <p className="text-table break-words text-muted">{selected.email}</p>
      <CertificateActions key={selected.publicCode} code={selected.publicCode} name={selected.fullName} canWithdraw />
      <Button
        onClick={() => {
          const next = new URLSearchParams(params);
          next.delete("cc");
          setParams(next, { replace: true, preventScrollReset: true });
        }}
      >
        {t("common.close")}
      </Button>
    </div>
  );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <SearchField label={t("admin.cert.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
        </div>
        <div className="basis-52">
          <Select
            label={t("admin.cert.status")}
            value={list.value("status")}
            onChange={(e) => list.setFilter({ status: e.target.value })}
            options={[["", t("admin.users.all")], ...STATUSES.map((s): [string, string] => [s, t(`admin.cert.${s}`)])]}
          />
        </div>
        <ExportButton path="/admin/certificates.xlsx" params={{ q: list.value("q"), status: list.value("status") }} fileName="chung-chi.xlsx" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0">
          <ListFrame list={list}>
            <DataTable
              label={t("nav.certificates")}
              columns={columns}
              rows={list.rows}
              rowKey={(c) => c.publicCode}
              error={list.error}
              onRetry={list.refetch}
              empty={
                list.filtered
                  ? { title: t("list.none"), action: <Button onClick={() => list.setFilter({ q: null, status: null })}>{t("list.clear")}</Button> }
                  : { title: t("admin.cert.empty") }
              }
              selected={picked}
              onSelect={(c) => {
                const next = new URLSearchParams(params);
                next.set("cc", c.publicCode);
                setParams(next, { replace: true, preventScrollReset: true });
              }}
              detail={<div className="pt-3 lg:hidden">{detail}</div>}
            />
          </ListFrame>
          <Pager list={list} />
        </div>
        <aside className="hidden rounded-dialog bg-paper p-4 lg:block" aria-label={t("nav.certificates")}>
          {detail || <p className="text-muted">{t("admin.cert.pick")}</p>}
        </aside>
      </div>
    </div>
  );
}
