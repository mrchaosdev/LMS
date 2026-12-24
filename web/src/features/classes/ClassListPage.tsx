import { Link } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import { useMe } from "@/shared/lib/session";
import type { ClassSummary } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { Button, buttonClass } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Meter } from "@/shared/ui/Meter";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { StatusTag } from "@/shared/ui/StatusTag";
import { Today } from "./Today";

function Row({ item }: { item: ClassSummary }) {
  const { enrolled, ready, held, released } = item.counts;
  return (
    <li className="relative grid gap-x-8 gap-y-2 border-b border-line bg-paper px-4 py-4 hover:bg-selected md:grid-cols-[minmax(0,1fr)_minmax(0,280px)]">
      <div className="min-w-0">
        <Link to={`/lop/${item.id}`} className="text-section font-bold break-words underline-offset-4 after:absolute after:inset-0 hover:underline">
          {item.title}
        </Link>
        {item.cancelled && <StatusTag tone="bad">{t("cls.cancelled.tag")}</StatusTag>}
        <p className="break-words text-muted">
          {item.code}. {item.courseTitle}
        </p>
        <p className="text-table">
          {t(item.kind === "self_paced" ? "cls.enrollWindow" : "cls.dates", { from: formatDate(item.startsOn), to: formatDate(item.endsOn) })}
          {item.accessDays ? `. ${t("cls.selfPaced", { days: item.accessDays })}` : ""}
        </p>
      </div>
      <div className="grid content-center gap-1">
        {!item.cancelled && ready > 0 && <p className="justify-self-start rounded-field bg-signal px-2 py-1 font-bold">{t("cls.row.ready", { n: ready })}</p>}
        {!item.cancelled && held > 0 && <p className="font-semibold text-wait">{t("cls.row.held", { n: held })}</p>}
        {item.cancelled ? null : enrolled === 0 ? (
          <p className="text-muted">{t("cls.row.nobody")}</p>
        ) : (
          <>
            <Meter value={released} max={enrolled} />
            <p className="text-table">{released === enrolled ? t("cls.row.all") : t("cls.row.released", { released, enrolled })}</p>
          </>
        )}
      </div>
    </li>
  );
}

export function ClassListPage() {
  const { data: me } = useMe();
  const list = useList<ClassSummary>(["classes"], "/classes", { filters: ["q", "status", "kind"] });
  const { rows } = list;
  const admin = me?.roles.some((r) => r.role === "admin") ?? false;
  const coordinator = admin || (me?.roles.some((r) => r.role === "coordinator") ?? false);
  const open = coordinator && (
    <Link to="/lop/moi" className={buttonClass("cta")}>
      {t("cls.open")}
    </Link>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {/* Quản trị thấy mọi lớp nên "hôm nay bạn dạy" không đúng với họ. */}
      {me && !admin && <Today />}
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <SearchField label={t("cls.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
        </div>
        <div className="basis-44">
          <Select
            label={t("cls.filter.status")}
            value={list.value("status")}
            onChange={(e) => list.setFilter({ status: e.target.value })}
            options={[["", t("cls.filter.all")], ...(["running", "upcoming", "ended"] as const).map((v): [string, string] => [v, t(`cls.status.${v}`)])]}
          />
        </div>
        <div className="basis-44">
          <Select
            label={t("cls.new.kind")}
            value={list.value("kind")}
            onChange={(e) => list.setFilter({ kind: e.target.value })}
            options={[["", t("cls.filter.all")], ["scheduled", t("cls.kind.scheduled")], ["self_paced", t("cls.kind.self_paced")]]}
          />
        </div>
        {open}
      </div>
      {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
      {!rows ? (
        !list.error && <Loading rows={4} />
      ) : list.total === 0 ? (
        list.filtered ? (
          <EmptyState title={t("list.none")} action={<Button onClick={() => list.setFilter({ q: null, status: null, kind: null })}>{t("list.clear")}</Button>} />
        ) : (
          <EmptyState title={t("cls.empty")} hint={t(coordinator ? "cls.empty.coordinator" : "cls.empty.instructor")} />
        )
      ) : (
        <ListFrame list={list}>
          <ul className="border-t-2 border-ink">
            {rows.map((item) => (
              <Row key={item.id} item={item} />
            ))}
          </ul>
        </ListFrame>
      )}
      <Pager list={list} />
    </div>
  );
}
