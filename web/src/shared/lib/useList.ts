import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router";
import { api } from "./api";
import type { Page } from "./types";

export const PAGE_SIZES = [20, 50, 100] as const;

type Options = {
  /** Tên bộ lọc trên URL, cũng là tên tham số gửi máy chủ. */
  filters?: string[];
  /** Tham số cố định, không nằm trên URL. */
  fixed?: Record<string, string>;
  /** Phân biệt khi một trang có hai danh sách. */
  prefix?: string;
};

/**
 * Hook chung cho mọi danh sách: trang, cỡ trang, tìm và bộ lọc nằm trên URL.
 * Đổi bộ lọc thì về trang 1. Đang tải trang mới thì giữ trang cũ.
 */
export function useList<T>(key: readonly unknown[], path: string, { filters = [], fixed = {}, prefix = "" }: Options = {}) {
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Math.floor(Number(params.get(`${prefix}page`))) || 1);
  const size = Number(params.get(`${prefix}pageSize`));
  const pageSize = PAGE_SIZES.find((n) => n === size) ?? 20;
  const value = (name: string) => params.get(prefix + name) ?? "";

  const search = new URLSearchParams({ ...fixed, page: String(page), pageSize: String(pageSize) });
  filters.forEach((name) => value(name) && search.set(name, value(name)));
  const query = useQuery({
    queryKey: [...key, search.toString()],
    queryFn: ({ signal }) => api<Page<T>>(`${path}?${search}`, { signal }),
    placeholderData: keepPreviousData,
  });

  const write = (changes: Record<string, string | null>, replace: boolean) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        Object.entries(changes).forEach(([name, v]) => (v ? next.set(prefix + name, v) : next.delete(prefix + name)));
        return next;
      },
      { replace, preventScrollReset: true },
    );

  // Sang trang thì đưa tiêu điểm về đầu danh sách, sau khi dòng mới đã vẽ.
  const top = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const stale = query.isPlaceholderData;
  useEffect(() => {
    if (!moved.current || stale || !query.data) return;
    moved.current = false;
    top.current?.focus();
  }, [stale, query.data, page]);

  const setPage = (n: number) => {
    moved.current = true;
    write({ page: n > 1 ? String(n) : null }, false);
  };
  const total = query.data?.total;
  // Trang trên URL vượt trang cuối (dữ liệu vừa bớt): về trang cuối.
  const beyond = !stale && total !== undefined && total > 0 && query.data?.items.length === 0 && page > 1;
  useEffect(() => {
    if (beyond && total !== undefined) write({ page: String(Math.ceil(total / pageSize)) }, true);
  });

  return {
    data: query.data,
    rows: query.data?.items,
    total: total ?? 0,
    error: query.error,
    refetch: () => void query.refetch(),
    stale,
    page,
    pageSize,
    top,
    value,
    setPage,
    setPageSize: (n: number) => write({ pageSize: n === 20 ? null : String(n), page: null }, true),
    setFilter: (changes: Record<string, string | null>) => write({ ...changes, page: null }, true),
    filtered: filters.some((name) => value(name) !== ""),
  };
}

export type List<T> = ReturnType<typeof useList<T>>;
