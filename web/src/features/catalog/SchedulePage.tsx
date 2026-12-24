import { Link } from "react-router";
import { t, todayInVietnam } from "@/shared/i18n";
import { useList } from "@/shared/lib/useList";
import { Button, buttonClass } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { ClassRows } from "./ClassRows";
import { monthName, useTitle } from "./format";
import { FIELDS, type CatalogClass } from "./types";

/** Sáu tháng kể từ tháng này, theo giờ Việt Nam. */
function months() {
  const [y = 0, m = 1] = todayInVietnam().split("-").map(Number);
  return Array.from({ length: 6 }, (_, i) => new Date(Date.UTC(y, m - 1 + i, 1)).toISOString().slice(0, 7));
}

export function SchedulePage() {
  useTitle(t("schedule.title"));
  const list = useList<CatalogClass>(["catalog", "classes"], "/catalog/classes", { filters: ["q", "field", "month"] });
  return (
    <div className="mx-auto max-w-[1328px] px-4 py-8 lg:px-14">
      <h1 className="title-page">{t("schedule.title")}</h1>
      <p className="mt-2 max-w-[65ch] text-lesson">{t("schedule.lead")}</p>
      <div className="mt-6 grid gap-4 md:grid-cols-[minmax(0,1fr)_220px_220px]">
        <SearchField label={t("schedule.search")} value={list.value("q")} onSearch={(v) => list.setFilter({ q: v || null })} />
        <Select
          label={t("catalog.by.field")}
          value={list.value("field")}
          onChange={(e) => list.setFilter({ field: e.target.value || null })}
          options={[["", t("catalog.all")], ...FIELDS.map((f): [string, string] => [f, t(`catalog.field.${f}`)])]}
        />
        <Select
          label={t("schedule.month")}
          value={list.value("month")}
          onChange={(e) => list.setFilter({ month: e.target.value || null })}
          options={[["", t("catalog.all")], ...months().map((m): [string, string] => [m, monthName(m)])]}
        />
      </div>
      <p role="status" className="mt-6 mb-3 font-semibold">
        {list.rows ? t("schedule.found", { n: list.total }) : ""}
      </p>
      <ListFrame list={list}>
        {list.error && !list.rows ? (
          <ErrorState error={list.error} onRetry={list.refetch} />
        ) : !list.rows ? (
          <Loading rows={6} />
        ) : list.rows.length === 0 ? (
          <div className="grid justify-items-start gap-3 border-l-8 border-signal bg-surface p-6">
            <p className="text-section font-bold">{t("schedule.none")}</p>
            <p>{t("schedule.noneHint")}</p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => list.setFilter({ q: null, field: null, month: null })}>{t("schedule.reset")}</Button>
              <Link to="/khoa-hoc?mode=self_paced" className={buttonClass("quiet")}>
                {t("schedule.selfPaced")}
              </Link>
            </div>
          </div>
        ) : (
          <ClassRows rows={list.rows} />
        )}
      </ListFrame>
      <Pager list={list} />
    </div>
  );
}
