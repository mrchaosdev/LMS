import type { ReactNode } from "react";
import { EmptyState } from "./EmptyState";
import { ErrorState } from "./ErrorState";
import { Loading } from "./Loading";

export type Column<T> = { key: string; header: string; cell: (row: T) => ReactNode };

type Props<T> = {
  label: string;
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  error?: unknown;
  onRetry?: () => void;
  empty: { title: string; hint?: string; action?: ReactNode };
  selected?: string | undefined;
  /** Có thì cột đầu là nút chọn hàng. */
  onSelect?: (row: T) => void;
  /** Nội dung đặt ngay dưới hàng đang chọn khi màn hình hẹp. */
  detail?: ReactNode;
};

export function DataTable<T>({ label, columns, rows, rowKey, error, onRetry, empty, selected, onSelect, detail }: Props<T>) {
  if (!rows) return error ? <ErrorState error={error} onRetry={onRetry} /> : <Loading rows={5} />;

  const first = (row: T, column: Column<T>) =>
    onSelect ? (
      <button
        type="button"
        className="min-h-11 text-left font-semibold underline decoration-2 underline-offset-4"
        aria-pressed={selected === rowKey(row)}
        onClick={() => onSelect(row)}
      >
        {column.cell(row)}
      </button>
    ) : (
      column.cell(row)
    );
  const [head, ...rest] = columns;

  return (
    <>
      {error ? <ErrorState error={error} onRetry={onRetry} /> : null}
      {rows.length === 0 ? (
        <EmptyState {...empty} />
      ) : (
        <>
          <table className="hidden w-full text-left text-table md:table">
            <caption className="sr-only">{label}</caption>
            <thead>
              <tr>
                {columns.map((c) => (
                  <th key={c.key} scope="col" className="border-b-2 border-ink px-2 py-2 font-semibold">
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={rowKey(row)} className={selected === rowKey(row) ? "bg-selected" : "bg-paper"}>
                  {columns.map((c, i) => (
                    <td key={c.key} className="border-b border-line px-2 py-2 align-middle break-words">
                      {i === 0 ? first(row, c) : c.cell(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="md:hidden" aria-label={label}>
            {rows.map((row) => (
              <li key={rowKey(row)} className={`border-b border-line p-3 ${selected === rowKey(row) ? "bg-selected" : "bg-paper"}`}>
                {head && <div className="break-words">{first(row, head)}</div>}
                <dl className="grid grid-cols-[minmax(0,1fr)] gap-1 text-table">
                  {rest.map((c) => {
                    // Ô không có gì để nói thì bỏ cả dòng.
                    const value = c.cell(row);
                    return value === null ? null : (
                      <div key={c.key} className="flex flex-wrap gap-x-2">
                        <dt className="text-muted">{c.header}</dt>
                        <dd className="min-w-0 break-words">{value}</dd>
                      </div>
                    );
                  })}
                </dl>
                {selected === rowKey(row) && detail}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
