/** Đánh giá viên: chân (.leg) và bảng ghi (.board) để hoạt cảnh điều khiển. */
export function AssessorFigure() {
  return (
    <g>
      <g className="leg back">
        <rect className="fill-ink" x="-15" y="-92" width="17" height="84" rx="6" />
        <rect className="fill-ink" x="-15" y="-14" width="27" height="14" rx="4" />
      </g>
      <g className="leg front">
        <rect className="fill-brand" x="-3" y="-92" width="17" height="84" rx="6" />
        <rect className="fill-ink" x="-3" y="-14" width="28" height="14" rx="4" />
      </g>
      <rect className="fill-safety" x="-23" y="-156" width="46" height="72" rx="12" />
      <rect className="fill-surface" x="-23" y="-122" width="46" height="8" />
      <rect className="fill-surface" x="-23" y="-104" width="46" height="8" />
      <circle className="fill-skin" cx="3" cy="-174" r="16" />
      <g transform="translate(2 -180) scale(0.82)">
        <path className="fill-signal" d="M-22 0C-22 -17 -13 -25 0 -25S22 -17 22 0Z" />
        <rect className="fill-signal" x="-28" y="-3" width="58" height="7" rx="3" />
        <rect className="fill-signal-shade" x="-4" y="-28" width="8" height="24" rx="3" />
      </g>
      <g className="board">
        <rect className="fill-paper" x="26" y="-146" width="38" height="48" rx="3" transform="rotate(12 45 -122)" />
        <path className="stroke-steel" d="M36 -128L56 -124M34 -118L54 -114M32 -108L46 -105" fill="none" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path className="stroke-brand" d="M-4 -142L10 -112L36 -110" fill="none" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

export function Assessor({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="-60 -215 140 220" aria-hidden="true">
      <AssessorFigure />
    </svg>
  );
}
