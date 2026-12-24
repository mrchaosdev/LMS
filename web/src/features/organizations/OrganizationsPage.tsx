import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { t } from "@/shared/i18n";
import { useStaff } from "@/shared/lib/session";
import type { Organization } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { OrganizationForm } from "@/shared/ui/OrganizationForm";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { StatusTag } from "@/shared/ui/StatusTag";

function Row({ org: o }: { org: Organization }) {
  return (
    <li className="relative grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-2 border-b border-line bg-paper px-4 py-4 hover:bg-selected md:grid-cols-[minmax(0,1fr)_minmax(0,280px)] md:items-center">
      <div className="min-w-0">
        <Link to={`/doanh-nghiep-khach/${o.id}`} className="text-section font-bold break-words underline-offset-4 after:absolute after:inset-0 hover:underline">
          {o.name}
        </Link>
        <p className="text-muted">{o.taxCode ? t("org.taxOf", { code: o.taxCode }) : t("org.noTax")}</p>
      </div>
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
        {!o.active && <StatusTag tone="wait">{t("org.inactive")}</StatusTag>}
        <span>{t("org.orders", { n: o.orders })}</span>
        <span>{t("org.learners", { n: o.learners })}</span>
      </p>
    </li>
  );
}

export function OrganizationsPage() {
  const staff = useStaff();
  const navigate = useNavigate();
  const list = useList<Organization>(["organizations"], "/organizations", { filters: ["q", "status"] });
  const [creating, setCreating] = useState(false);
  const { rows } = list;
  if (!staff) return <EmptyState title={t("org.denied")} hint={t("org.deniedHint")} />;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <SearchField label={t("org.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
        </div>
        <div className="min-w-0 basis-52">
          <Select
            label={t("org.filter")}
            value={list.value("status")}
            onChange={(e) => list.setFilter({ status: e.target.value })}
            options={[["", t("org.all")], ["active", t("org.active")], ["inactive", t("org.inactive")]]}
          />
        </div>
        <Button look="cta" onClick={() => setCreating(true)}>
          {t("org.create")}
        </Button>
      </div>
      {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
      {!rows ? (
        !list.error && <Loading rows={4} />
      ) : list.total === 0 ? (
        list.filtered ? (
          <EmptyState title={t("list.none")} action={<Button onClick={() => list.setFilter({ q: null, status: null })}>{t("list.clear")}</Button>} />
        ) : (
          <EmptyState title={t("org.empty")} hint={t("org.emptyHint")} />
        )
      ) : (
        <ListFrame list={list}>
          <ul className="border-t-2 border-ink">
            {rows.map((o) => (
              <Row key={o.id} org={o} />
            ))}
          </ul>
        </ListFrame>
      )}
      <Pager list={list} />
      <Dialog open={creating} onClose={() => setCreating(false)} title={t("org.create")}>
        <OrganizationForm
          submit={t("org.create.submit")}
          onCancel={() => setCreating(false)}
          onDone={(o) => void navigate(`/doanh-nghiep-khach/${o.id}`, { state: { notice: t("org.created", { name: o.name }) } })}
        />
      </Dialog>
    </div>
  );
}
