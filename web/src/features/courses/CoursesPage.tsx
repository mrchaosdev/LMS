import { Link } from "react-router";
import { t, type Key } from "@/shared/i18n";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { DataTable, type Column } from "@/shared/ui/DataTable";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { StatusTag } from "@/shared/ui/StatusTag";
import { CreateCourse } from "./CreateCourse";
import { FIELDS, type CourseRow } from "./types";

export function CoursesPage() {
  const list = useList<CourseRow>(["admin", "courses"], "/admin/courses", { filters: ["q", "field", "listed"] });
  const columns: Column<CourseRow>[] = [
    {
      key: "title",
      header: t("crs.col.course"),
      cell: (c) => (
        <Link to={`/khoa/${c.id}`} className="inline-flex min-h-11 items-center font-semibold underline decoration-2 underline-offset-4">
          {c.title}
        </Link>
      ),
    },
    { key: "code", header: t("crs.col.code"), cell: (c) => c.code },
    { key: "field", header: t("catalog.by.field"), cell: (c) => (c.field ? t(`catalog.field.${c.field}` as Key) : t("crs.unset")) },
    { key: "use", header: t("crs.col.use"), cell: (c) => (c.runningClasses + c.learners === 0 ? t("crs.unused") : t("crs.use", { c: c.runningClasses, n: c.learners })) },
    { key: "version", header: t("crs.col.version"), cell: (c) => (c.publishedVersion ? t("crs.version", { n: c.publishedVersion }) : t("crs.noVersion")) },
    {
      key: "listed",
      header: t("crs.col.listed"),
      cell: (c) => (
        <span className="flex flex-wrap items-center gap-x-3">
          <StatusTag tone={c.listed ? "ok" : "neutral"}>{t(c.listed ? "crs.listed" : "crs.hidden")}</StatusTag>
          <Link to={`/danh-muc/${c.id}`} aria-label={t("crs.editListingOf", { name: c.title })} className="inline-flex min-h-11 items-center underline underline-offset-4">
            {t("crs.editListing")}
          </Link>
        </span>
      ),
    },
  ];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex justify-end">
        <CreateCourse />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-0 flex-1 basis-64">
          <SearchField label={t("crs.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
        </div>
        <div className="basis-52">
          <Select
            label={t("catalog.by.field")}
            value={list.value("field")}
            onChange={(e) => list.setFilter({ field: e.target.value })}
            options={[["", t("catalog.all")], ...FIELDS.map((f): [string, string] => [f, t(`catalog.field.${f}`)])]}
          />
        </div>
        <div className="basis-52">
          <Select
            label={t("crs.col.listed")}
            value={list.value("listed")}
            onChange={(e) => list.setFilter({ listed: e.target.value })}
            options={[["", t("catalog.all")], ["true", t("crs.listed")], ["false", t("crs.hidden")]]}
          />
        </div>
      </div>
      <ListFrame list={list}>
        <DataTable
          label={t("nav.courses")}
          columns={columns}
          rows={list.rows}
          rowKey={(c) => c.id}
          error={list.error}
          onRetry={list.refetch}
          empty={
            list.filtered
              ? { title: t("list.none"), action: <Button onClick={() => list.setFilter({ q: null, field: null, listed: null })}>{t("list.clear")}</Button> }
              : { title: t("crs.empty"), hint: t("crs.emptyHint") }
          }
        />
      </ListFrame>
      <Pager list={list} />
    </div>
  );
}
