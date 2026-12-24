import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { Page } from "@/shared/lib/types";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { Meter } from "@/shared/ui/Meter";
import { Pager } from "@/shared/ui/Pager";
import { PAGE_SIZES } from "@/shared/lib/useList";

const KEYS = ["content", "instructor", "organisation", "usefulness", "recommend"] as const;
type Results = { invited: number; answered: number; averages: Record<(typeof KEYS)[number], number> | null; comments: Page<string> };

export function SurveyTab({ classId }: { classId: string }) {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(params.get("page"))) || 1);
  const pageSize = PAGE_SIZES.find((n) => n === Number(params.get("pageSize"))) ?? 20;
  const query = useQuery({
    queryKey: ["survey-results", classId, page, pageSize],
    queryFn: ({ signal }) => api<Results>(`/classes/${classId}/survey?page=${page}&pageSize=${pageSize}`, { signal }),
    placeholderData: keepPreviousData,
  });
  const write = (name: string, value: string | null) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (value) next.set(name, value);
        else next.delete(name);
        if (name === "pageSize") next.delete("page");
        return next;
      },
      { preventScrollReset: true },
    );
  const d = query.data;
  if (!d) return query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={5} />;
  const format = (n: number) => new Intl.NumberFormat(document.documentElement.lang, { maximumFractionDigits: 1 }).format(n);
  return (
    <div className="grid max-w-[80ch] grid-cols-[minmax(0,1fr)] gap-6">
      {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
      <p className="text-section font-bold">{t("survres.answered", { answered: d.answered, invited: d.invited })}</p>
      {!d.averages ? (
        <EmptyState title={t("survres.few")} hint={t("survres.fewHint")} />
      ) : (
        <>
          <dl className="border-t-2 border-ink">
            {KEYS.map((k) => (
              <div key={k} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 border-b border-line bg-paper px-4 py-3">
                <dt>{t(`survres.${k}`)}</dt>
                <dd className="font-bold tabular-nums">{t("rubric.got", { n: format(d.averages![k]), max: k === "recommend" ? 10 : 5 })}</dd>
                <dd className="col-span-2">
                  <Meter value={d.averages![k]} max={k === "recommend" ? 10 : 5} />
                </dd>
              </div>
            ))}
          </dl>
          <section className="grid gap-2">
            <h2 className="text-section font-bold">{t("survres.comments", { n: d.comments.total })}</h2>
            {d.comments.total === 0 ? (
              <p className="text-muted">{t("survres.noComments")}</p>
            ) : (
              <ul className="border-t-2 border-ink">
                {d.comments.items.map((c, i) => (
                  <li key={i} className="border-b border-line bg-paper px-4 py-3 break-words whitespace-pre-wrap">
                    {c}
                  </li>
                ))}
              </ul>
            )}
            <Pager
              list={{ total: d.comments.total, page, pageSize, stale: query.isPlaceholderData, setPage: (n) => write("page", n > 1 ? String(n) : null), setPageSize: (n) => write("pageSize", n === 20 ? null : String(n)) }}
            />
          </section>
        </>
      )}
    </div>
  );
}
