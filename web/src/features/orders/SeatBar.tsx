import { t } from "@/shared/i18n";
import type { Order, SeatState } from "@/shared/lib/types";
import { SEAT_STATES } from "./common";

const FILL: Record<SeatState, string> = {
  completed: "fill-brand stroke-paper",
  learning: "fill-mid stroke-paper",
  invited: "fill-signal stroke-paper",
  unassigned: "fill-paper stroke-control",
};

export function Swatch({ state }: { state: SeatState }) {
  return (
    <svg className="size-4 flex-none" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1" y="1" width="14" height="14" strokeWidth="2" strokeDasharray={state === "unassigned" ? "4 3" : undefined} className={FILL[state]} />
    </svg>
  );
}

/** Một thanh ghế bốn đoạn, dài đúng theo số chỗ. Số luôn nằm cạnh bằng chữ nên thanh ẩn với trình đọc. */
export function SeatBar({ order }: { order: Order }) {
  let x = 0;
  return (
    <svg className="block h-4 w-full bg-paper" viewBox={`0 0 ${order.seatsTotal} 10`} preserveAspectRatio="none" aria-hidden="true">
      {SEAT_STATES.map((state) => {
        const width = order.seats[state];
        const left = x;
        x += width;
        if (!width) return null;
        return (
          <rect
            key={state}
            x={left}
            width={width}
            height="10"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
            strokeDasharray={state === "unassigned" ? "6 4" : undefined}
            className={FILL[state]}
          />
        );
      })}
    </svg>
  );
}

export function SeatLegend({ order }: { order: Order }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-table">
      {SEAT_STATES.map((state) => (
        <li key={state} className="flex items-center gap-1">
          <Swatch state={state} />
          <span className={state === "unassigned" && order.seats[state] > 0 ? "font-bold" : ""}>{t(`orders.count.${state}`, { n: order.seats[state] })}</span>
        </li>
      ))}
    </ul>
  );
}
