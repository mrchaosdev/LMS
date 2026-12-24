import { Link } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import type { Order } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { Button, buttonClass } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { StatusTag } from "@/shared/ui/StatusTag";
import { expired, ORDER_STATUSES, TONE } from "./common";
import { useStaff } from "@/shared/lib/session";
import { SeatBar, SeatLegend } from "./SeatBar";

function Row({ order: o, staff }: { order: Order; staff: boolean }) {
  return (
    <li className="relative grid grid-cols-[minmax(0,1fr)] gap-x-8 gap-y-3 border-b border-line bg-paper px-4 py-4 hover:bg-selected md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <Link to={`/don/${o.id}`} className="text-section font-bold break-words underline-offset-4 after:absolute after:inset-0 hover:underline">
          {staff ? o.organizationName : o.classTitle}
        </Link>
        <p className="break-words">
          {t("orders.number", { number: o.number })}
          {staff ? `. ${o.classTitle}` : ""}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-table">
          {expired(o) ? <StatusTag tone="bad">{t("orders.status.expired")}</StatusTag> : <StatusTag tone={TONE[o.status]}>{t(`orders.status.${o.status}`)}</StatusTag>}
          <span className="text-muted">{t("orders.until", { date: formatDate(o.expiresOn) })}</span>
        </p>
      </div>
      <div className="grid min-w-0 content-center gap-2">
        <p className="font-semibold">{t("orders.seats", { n: o.seatsTotal })}</p>
        <SeatBar order={o} />
        <SeatLegend order={o} />
      </div>
    </li>
  );
}

export function OrdersPage() {
  const staff = useStaff();
  const list = useList<Order>(["orders"], "/orders", { filters: ["q", "status", "organizationId"] });
  const org = list.value("organizationId");
  const { rows } = list;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <SearchField label={t("orders.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
        </div>
        <div className="min-w-0 basis-52">
          <Select
            label={t("orders.filter")}
            value={list.value("status")}
            onChange={(e) => list.setFilter({ status: e.target.value })}
            options={[["", t("orders.all")], ...ORDER_STATUSES.map((s): [string, string] => [s, t(`orders.status.${s}`)])]}
          />
        </div>
        {staff && (
          <Link to="/don/moi" className={buttonClass("cta")}>
            {t("orders.create")}
          </Link>
        )}
      </div>
      {org && staff && (
        <div className="flex flex-wrap items-center gap-3 border-l-8 border-mid bg-paper p-3">
          <p className="font-semibold break-words">{t("orders.ofOrg", { name: rows?.[0]?.organizationName ?? t("orders.ofOrg.one") })}</p>
          <Button onClick={() => list.setFilter({ organizationId: null })}>{t("orders.ofOrg.all")}</Button>
          <Link to={`/doanh-nghiep-khach/${org}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
            {t("orders.ofOrg.open")}
          </Link>
        </div>
      )}
      {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
      {!rows ? (
        !list.error && <Loading rows={4} />
      ) : list.total === 0 ? (
        list.filtered ? (
          <EmptyState title={t("list.none")} action={<Button onClick={() => list.setFilter({ q: null, status: null, organizationId: null })}>{t("list.clear")}</Button>} />
        ) : (
          <EmptyState title={t("orders.empty")} hint={t(staff ? "orders.empty.staff" : "orders.empty.buyer")} />
        )
      ) : (
        <ListFrame list={list}>
          <ul className="border-t-2 border-ink">
            {rows.map((o) => (
              <Row key={o.id} order={o} staff={staff} />
            ))}
          </ul>
        </ListFrame>
      )}
      <Pager list={list} />
    </div>
  );
}
