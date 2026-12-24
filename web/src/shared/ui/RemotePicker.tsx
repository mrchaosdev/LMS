import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { Page } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { SearchField } from "@/shared/ui/SearchField";

type Props<T> = {
  legend: string;
  search: string;
  path: string;
  initial?: string | undefined;
  keep?: (item: T) => boolean;
  /** Máy chủ trả hình dạng khác thì đổi ở đây. */
  adapt?: (raw: never) => T;
  title: (item: T) => string;
  note: (item: T) => string;
  value: T | null;
  onPick: (item: T | null) => void;
  error?: string | undefined;
  empty: string;
};

/** Chọn một mục trong danh sách dài: gõ để tìm trên máy chủ, chọn xong thì gọn lại một dòng. */
export function RemotePicker<T extends { id: string }>(p: Props<T>) {
  const id = useId();
  const [q, setQ] = useState(p.initial ?? "");
  const query = useQuery({
    queryKey: ["pick", p.path, q],
    queryFn: ({ signal }) => api<Page<T>>(`${p.path}?${new URLSearchParams({ q: q.slice(0, 100), pageSize: "20" })}`, { signal }),
    placeholderData: keepPreviousData,
    enabled: !p.value,
  });
  const { adapt } = p;
  const found = adapt ? query.data?.items.map((raw) => adapt(raw as never)) : query.data?.items;
  const items = found?.filter(p.keep ?? (() => true));
  return (
    <fieldset className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2" aria-describedby={p.error ? id : undefined}>
      <legend className="mb-1 text-section font-bold">{p.legend}</legend>
      {p.error && (
        <p id={id} role="alert" className="text-table font-semibold text-bad">
          {p.error}
        </p>
      )}
      {p.value ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-l-8 border-ok bg-paper p-3">
          <p className="min-w-0 break-words">
            <b className="block">{p.title(p.value)}</b>
            <span className="text-table text-muted">{p.note(p.value)}</span>
          </p>
          <Button onClick={() => p.onPick(null)}>{t("orders.pick.change")}</Button>
        </div>
      ) : (
        <>
          <SearchField label={p.search} value={q} onSearch={setQ} />
          {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
          {!items ? (
            !query.error && <Loading rows={2} />
          ) : items.length === 0 ? (
            <p role="status">{p.empty}</p>
          ) : (
            <ul className="max-h-72 overflow-y-auto border-t-2 border-ink bg-paper">
              {items.map((item) => (
                <li key={item.id} className="border-b border-line">
                  <button type="button" className="block min-h-11 w-full px-3 py-2 text-left break-words hover:bg-selected" onClick={() => p.onPick(item)}>
                    <b className="block">{p.title(item)}</b>
                    <span className="text-table text-muted">{p.note(item)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {query.data && query.data.total > query.data.items.length && <p className="text-table text-muted">{t("orders.pick.more", { total: query.data.total })}</p>}
        </>
      )}
    </fieldset>
  );
}
