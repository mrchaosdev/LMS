import { t } from "@/shared/i18n";

export type HelmetKind = "ready" | "missing" | "failed";

/** Một mũ, gốc tọa độ ở giữa vành. Ba kiểu khác nhau cả về hình, không chỉ màu. */
export function HelmetShape({ kind }: { kind: HelmetKind }) {
  if (kind === "missing")
    return (
      <path className="stroke-paper" d="M-22 0C-22 -17 -13 -25 0 -25S22 -17 22 0Z M-27 2H29" fill="none" strokeWidth="4" strokeDasharray="6 5" />
    );
  const shell = kind === "failed" ? "fill-safety" : "fill-signal";
  return (
    <g>
      <path className={shell} d="M-22 0C-22 -17 -13 -25 0 -25S22 -17 22 0Z" />
      <rect className={shell} x="-28" y="-3" width="58" height="7" rx="3" />
      <rect className={kind === "failed" ? "fill-ink" : "fill-signal-shade"} x="-4" y="-28" width="8" height="24" rx="3" />
    </g>
  );
}

export function Helmet({ kind, className = "" }: { kind: HelmetKind; className?: string }) {
  return (
    <svg className={className} viewBox="-30 -32 62 40" aria-hidden="true">
      <HelmetShape kind={kind} />
    </svg>
  );
}

const COLUMNS = 8;

/** Giá treo mũ. Luôn đi kèm câu nêu số bằng chữ ở nơi dùng. */
export function HelmetRack({ kinds, className = "" }: { kinds: HelmetKind[]; className?: string }) {
  const rows = Math.ceil(kinds.length / COLUMNS);
  return (
    <svg className={`rack ${className}`} viewBox={`0 0 602 ${rows * 78 + 4}`} role="img" aria-label={t("art.rack", { n: kinds.length })}>
      {Array.from({ length: rows }, (_, row) => (
        <rect key={row} className="fill-mid" x="0" y={8 + row * 78} width="602" height="7" rx="3" />
      ))}
      {kinds.map((kind, i) => (
        <g key={i} className="hm" data-g={kind} transform={`translate(${42 + (i % COLUMNS) * 74} ${62 + Math.floor(i / COLUMNS) * 78})`}>
          <g className="hi">
            <path className="stroke-steel" d="M0 -50V-26" fill="none" strokeWidth="5" strokeLinecap="round" />
            <g transform="scale(1.08)">
              <HelmetShape kind={kind} />
            </g>
          </g>
        </g>
      ))}
    </svg>
  );
}
