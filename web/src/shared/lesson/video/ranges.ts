import type { Range } from "../types";

/** Gộp các đoạn chồng hoặc nối nhau, giống cách máy chủ hợp đoạn. */
export function merge(ranges: Range[]): Range[] {
  const sorted = [...ranges].filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const out: Range[] = [];
  for (const [from, to] of sorted) {
    const last = out[out.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  return out;
}

export const total = (ranges: Range[]) => ranges.reduce((sum, [a, b]) => sum + b - a, 0);

/** Số giây chưa xem trong đoạn [from, to). */
export const unseen = (seen: Range[], from: number, to: number) =>
  to - from - total(merge(seen.map(([a, b]): Range => [Math.max(a, from), Math.min(b, to)])));

export const clock = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`;
};
