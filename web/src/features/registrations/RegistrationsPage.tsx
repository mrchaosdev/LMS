import { useState } from "react";
import { useSearchParams } from "react-router";
import { formatTime, t } from "@/shared/i18n";
import { useMe } from "@/shared/lib/session";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { DataTable, type Column } from "@/shared/ui/DataTable";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { StatusTag } from "@/shared/ui/StatusTag";
import { RegistrationPanel } from "./RegistrationPanel";
import { STATUSES, TONE, type Registration } from "./types";

export function RegistrationsPage() {
  const [params, setParams] = useSearchParams();
  const { data: me } = useMe();
  const canEnroll = me?.roles.some((r) => r.role === "coordinator" || r.role === "admin") ?? false;
  const canOrder = me?.roles.some((r) => r.role === "finance" || r.role === "admin") ?? false;
  const list = useList<Registration>(["registrations"], "/registrations", { filters: ["q", "status", "kind"] });
  const [notice, setNotice] = useState("");
  const picked = params.get("dk") ?? undefined;
  const selected = list.rows?.find((r) => r.id === picked);
  const status = list.value("status");
  const columns: Column<Registration>[] = [
    { key: "name", header: t("reg.col.who"), cell: (r) => r.fullName },
    { key: "company", header: t("reg.col.company"), cell: (r) => (r.company ? `${r.company}, ${t("reg.seats", { n: r.seats })}` : t("reg.personal")) },
    { key: "course", header: t("reg.col.course"), cell: (r) => (r.classCode ? `${r.courseTitle}, ${r.classCode}` : r.courseTitle) },
    { key: "at", header: t("reg.col.at"), cell: (r) => formatTime(r.createdAt) },
    { key: "status", header: t("reg.col.status"), cell: (r) => <StatusTag tone={TONE[r.status]}>{t(`reg.status.${r.status}`)}</StatusTag> },
  ];
  const detail = selected && (
    <RegistrationPanel
      key={`${selected.id}-${selected.version}`}
      row={selected}
      canEnroll={canEnroll}
      canOrder={canOrder}
      onDone={setNotice}
    />
  );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div role="group" aria-label={t("reg.col.status")} className="flex flex-wrap gap-2">
        {["", ...STATUSES].map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={status === s}
            onClick={() => list.setFilter({ status: s || null })}
            className="min-h-11 rounded-field border border-control bg-paper px-4 font-semibold hover:bg-selected aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
          >
            {s ? t(`reg.status.${s}` as "reg.status.new") : t("catalog.all")}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <SearchField label={t("reg.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
        </div>
        <div className="basis-52">
          <Select
            label={t("reg.kind")}
            value={list.value("kind")}
            onChange={(e) => list.setFilter({ kind: e.target.value })}
            options={[["", t("catalog.all")], ["individual", t("reg.personal")], ["company", t("reg.col.company")]]}
          />
        </div>
      </div>
      <p role="status" className={notice ? "border-l-8 border-ok bg-paper p-3 font-semibold" : "sr-only"}>
        {notice}
      </p>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <ListFrame list={list}>
            <DataTable
              label={t("nav.registrations")}
              columns={columns}
              rows={list.rows}
              rowKey={(r) => r.id}
              error={list.error}
              onRetry={list.refetch}
              empty={
                list.filtered
                  ? { title: t("list.none"), action: <Button onClick={() => list.setFilter({ q: null, status: null, kind: null })}>{t("list.clear")}</Button> }
                  : { title: t("reg.empty"), hint: t("reg.emptyHint") }
              }
              selected={picked}
              onSelect={(r) => {
                setNotice("");
                const next = new URLSearchParams(params);
                next.set("dk", r.id);
                setParams(next, { replace: true, preventScrollReset: true });
              }}
              detail={<div className="pt-3 lg:hidden">{detail}</div>}
            />
          </ListFrame>
          <Pager list={list} />
        </div>
        <aside className="hidden rounded-dialog bg-paper p-5 lg:sticky lg:top-4 lg:block" aria-label={t("reg.detail")}>
          {detail || <p className="text-muted">{t("reg.pick")}</p>}
        </aside>
      </div>
    </div>
  );
}
