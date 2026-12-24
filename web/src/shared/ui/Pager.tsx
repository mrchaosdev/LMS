import { useState } from "react";
import { t } from "@/shared/i18n";
import { PAGE_SIZES } from "@/shared/lib/useList";
import { Button } from "./Button";

type Props = {
  list: { total: number; page: number; pageSize: number; stale: boolean; setPage: (n: number) => void; setPageSize: (n: number) => void };
};

/** 1 ... 5 6 7 ... 16. Khoảng hở chỉ một trang thì hiện luôn số đó. */
function numbers(page: number, last: number): (number | null)[] {
  const keep = [...new Set([1, page - 1, page, page + 1, last])].filter((n) => n >= 1 && n <= last).sort((a, b) => a - b);
  return keep.flatMap((n, i) => {
    const before = keep[i - 1] ?? 0;
    return n - before === 2 ? [n - 1, n] : n - before > 2 ? [null, n] : [n];
  });
}

export function Pager({ list }: Props) {
  const { total, page, pageSize, setPage } = list;
  const [jump, setJump] = useState("");
  const last = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const from = Math.min(total, (page - 1) * pageSize + 1);
  const go = () => {
    const n = Math.floor(Number(jump));
    setJump("");
    if (n >= 1) setPage(Math.min(last, n));
  };

  return (
    <nav aria-label={t("list.pager")} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
      <p role="status" className="text-table font-semibold">
        {t("list.range", { from, to: Math.min(total, page * pageSize), total })}
      </p>
      {last > 1 && (
        <div className="flex flex-wrap items-center gap-1">
          <Button onClick={() => setPage(page - 1)} disabled={page <= 1}>
            {t("list.prev")}
          </Button>
          <span className="px-3 font-semibold md:hidden">{t("list.of", { page, last })}</span>
          <ol className="hidden items-center gap-1 md:flex">
            {numbers(page, last).map((n, i) => (
              <li key={n ?? `gap-${i}`}>
                {n === null ? (
                  <span className="px-2 text-muted">...</span>
                ) : (
                  <button
                    type="button"
                    aria-current={n === page ? "page" : undefined}
                    aria-label={t("list.page", { n })}
                    onClick={() => setPage(n)}
                    className="min-h-11 min-w-11 rounded-field px-2 tabular-nums hover:bg-selected aria-[current=page]:bg-ink aria-[current=page]:font-bold aria-[current=page]:text-paper"
                  >
                    {n}
                  </button>
                )}
              </li>
            ))}
          </ol>
          <Button onClick={() => setPage(page + 1)} disabled={page >= last}>
            {t("list.next")}
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-4 text-table max-md:hidden">
        {total > PAGE_SIZES[0] && (
          <label className="flex items-center gap-2">
            {t("list.size")}
            <select className="min-h-11 rounded-field border border-control bg-paper px-2" value={pageSize} onChange={(e) => list.setPageSize(Number(e.target.value))}>
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
        {last > 5 && (
          <label className="flex items-center gap-2">
            {t("list.jump")}
            <input
              inputMode="numeric"
              className="min-h-11 w-16 rounded-field border border-control bg-paper px-2"
              value={jump}
              onChange={(e) => setJump(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter") return;
                e.preventDefault();
                go();
              }}
            />
          </label>
        )}
      </div>
    </nav>
  );
}
