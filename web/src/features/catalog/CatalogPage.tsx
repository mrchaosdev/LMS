import { useQuery } from "@tanstack/react-query";
import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import { t, type Key } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { CourseCard, CourseCardSkeleton } from "./CourseCard";
import { useTitle } from "./format";
import { FIELDS, LEVELS, MODES, SORTS, type CourseCardData, type CourseField } from "./types";

export const useFieldCounts = () =>
  useQuery({ queryKey: ["catalog", "fields"], queryFn: ({ signal }) => api<{ field: CourseField; count: number }[]>("/catalog/fields", { signal }), staleTime: 300_000 });

export function CatalogPage() {
  useTitle(t("catalog.title"));
  const list = useList<CourseCardData>(["catalog", "courses"], "/catalog/courses", { filters: ["q", "field", "level", "mode", "sort"] });
  const counts = useFieldCounts().data;
  const [open, setOpen] = useState(false);
  const field = list.value("field");
  const active = (["field", "level", "mode"] as const).filter((k) => list.value(k));
  const q = list.value("q");
  const reset = () => list.setFilter({ q: null, field: null, level: null, mode: null });

  const group = (name: "field" | "level" | "mode", values: readonly string[], note?: (v: string) => number | undefined) => (
    <fieldset>
      <legend className="pb-1 font-bold">{t(`catalog.by.${name}`)}</legend>
      {["", ...values].map((v) => (
        <label key={v} className="flex min-h-11 cursor-pointer items-center gap-3 hover:underline lg:min-h-9">
          <input type="radio" name={name} className="size-5 accent-brand" checked={list.value(name) === v} onChange={() => list.setFilter({ [name]: v || null })} />
          <span className={list.value(name) === v ? "font-semibold" : ""}>{v ? t(`catalog.${name}.${v}` as Key) : t("catalog.all")}</span>
          {v && note?.(v) !== undefined && <span className="ml-auto text-table text-muted tabular-nums">{note(v)}</span>}
        </label>
      ))}
    </fieldset>
  );

  return (
    <div className="mx-auto max-w-[1328px] px-4 py-8 lg:px-14">
      <h1 className="title-page">{field ? t("catalog.titleField", { field: t(`catalog.field.${field}` as Key) }) : t("catalog.title")}</h1>
      <div className="mt-6 grid gap-x-12 gap-y-6 lg:grid-cols-[240px_minmax(0,1fr)]">
        <div>
          <Button className="w-full gap-2 lg:hidden" aria-expanded={open} aria-controls="loc" onClick={() => setOpen(!open)}>
            <SlidersHorizontal className="size-5" aria-hidden="true" />
            {active.length ? t("catalog.filterOn", { n: active.length }) : t("catalog.filter")}
          </Button>
          <div id="loc" className={`${open ? "grid" : "hidden"} gap-6 max-lg:mt-4 max-lg:border-b max-lg:border-line max-lg:pb-4 lg:grid`}>
            {group("field", FIELDS, (v) => counts?.find((c) => c.field === v)?.count)}
            {group("level", LEVELS)}
            {group("mode", MODES)}
          </div>
        </div>
        <div className="min-w-0">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_220px]">
            <SearchField label={t("catalog.search")} value={q} onSearch={(v) => list.setFilter({ q: v || null })} />
            <Select
              label={t("catalog.sort")}
              value={list.value("sort") || "popular"}
              onChange={(e) => list.setFilter({ sort: e.target.value === "popular" ? null : e.target.value })}
              options={SORTS.map((s) => [s, t(`catalog.sort.${s}`)])}
            />
          </div>
          <div className="mt-4 flex min-h-11 flex-wrap items-center gap-2">
            <p role="status" className="mr-2 font-semibold">
              {list.rows ? t("catalog.found", { n: list.total }) : t("common.loading")}
            </p>
            {active.map((k) => (
              <button key={k} type="button" className="min-h-11 rounded-field bg-selected px-3 text-table font-semibold hover:bg-line" onClick={() => list.setFilter({ [k]: null })}>
                {t("catalog.drop", { name: t(`catalog.${k}.${list.value(k)}` as Key) })}
              </button>
            ))}
          </div>
          <ListFrame list={list}>
            {list.error && !list.rows ? (
              <ErrorState error={list.error} onRetry={list.refetch} />
            ) : list.rows?.length === 0 ? (
              <div className="grid justify-items-start gap-3 border-l-8 border-signal bg-surface p-6">
                <p className="text-section font-bold">{q ? t("catalog.noneFor", { q }) : t("catalog.none")}</p>
                <p className="max-w-[60ch]">{t("catalog.noneHint")}</p>
                <Button onClick={reset}>{t("catalog.reset")}</Button>
              </div>
            ) : (
              <ul className="mt-2 grid gap-x-6 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
                {list.rows?.map((c) => (
                  <li key={c.slug}>
                    <CourseCard course={c} heading="h2" />
                  </li>
                )) ?? [1, 2, 3, 4, 5, 6].map((n) => <li key={n}><CourseCardSkeleton /></li>)}
              </ul>
            )}
          </ListFrame>
          <div className="mt-8 border-t border-line">
            <Pager list={list} />
          </div>
        </div>
      </div>
    </div>
  );
}
