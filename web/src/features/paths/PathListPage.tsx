import { Link } from "react-router";
import { t } from "@/shared/i18n";
import type { PathSummary } from "@/shared/lib/work";
import { useList } from "@/shared/lib/useList";
import { Button, buttonClass } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { StatusTag } from "@/shared/ui/StatusTag";

export function PathListPage() {
  const list = useList<PathSummary>(["paths"], "/paths", { filters: ["q", "retired"] });
  return (
    <>
      <PageBand
        title={t("nav.pathAdmin")}
        meta={<p>{t("path.intro")}</p>}
        aside={
          <Link to="/quan-ly-lo-trinh/moi" className={buttonClass("cta", "justify-self-start lg:justify-self-end")}>
            {t("path.new")}
          </Link>
        }
      />
      <PageBody>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <SearchField label={t("path.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
          </div>
          <div className="min-w-0 basis-52">
            <Select
              label={t("padm.state")}
              value={list.value("retired")}
              onChange={(e) => list.setFilter({ retired: e.target.value })}
              options={[["", t("catalog.all")], ["false", t("path.live")], ["true", t("path.retired")]]}
            />
          </div>
        </div>
        {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
        {!list.rows ? (
          !list.error && <Loading rows={4} />
        ) : list.total === 0 ? (
          list.filtered ? (
            <EmptyState title={t("list.none")} action={<Button onClick={() => list.setFilter({ q: null, retired: null })}>{t("list.clear")}</Button>} />
          ) : (
            <EmptyState title={t("padm.empty")} hint={t("padm.emptyHint")} />
          )
        ) : (
          <ListFrame list={list}>
            <ul className="border-t-2 border-ink">
              {list.rows.map((p) => (
                <li key={p.id} className="relative flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-paper px-4 py-3 hover:bg-selected">
                  <span className="min-w-0 flex-1 basis-56">
                    <Link to={`/quan-ly-lo-trinh/${p.id}`} className="font-bold break-words underline-offset-4 after:absolute after:inset-0 hover:underline">
                      {p.title}
                    </Link>
                    <span className="block text-table break-words text-muted">{p.code}</span>
                  </span>
                  <span className="text-table tabular-nums">{t("path.counts", { courses: p.courses, learners: p.learners })}</span>
                  {p.retired && <StatusTag tone="neutral">{t("path.retired")}</StatusTag>}
                </li>
              ))}
            </ul>
          </ListFrame>
        )}
        <Pager list={list} />
      </PageBody>
    </>
  );
}
