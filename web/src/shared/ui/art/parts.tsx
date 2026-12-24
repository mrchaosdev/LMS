/** Phần chung của các cảnh: ống phía sau, mặt đất có vạch, kính lúp khoanh bằng chứng. */
const POSTS = Array.from({ length: 10 }, (_, i) => 60 + i * 150);

export function Pipe({ width }: { width: number }) {
  return (
    <g>
      <rect className="fill-steel" x="0" y="396" width={width} height="12" />
      {POSTS.filter((x) => x < width).map((x) => (
        <g key={x} className="fill-mid">
          <rect x={x} y="390" width="10" height="24" />
          <rect x={x + 2} y="412" width="6" height="30" />
        </g>
      ))}
    </g>
  );
}

export function Ground({ width }: { width: number }) {
  return (
    <g>
      <rect className="fill-ink" x="0" y="440" width={width} height="100" />
      <rect className="fill-signal" x="0" y="440" width={width} height="6" />
    </g>
  );
}

export function EvidenceLens({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  const x = cx + 0.74 * r;
  const y = cy + 0.74 * r;
  return (
    <g className="tag">
      <circle className="stroke-safety" cx={cx} cy={cy} r={r} fill="none" strokeWidth="9" />
      <path className="stroke-safety" d={`M${x} ${y}l22 22`} fill="none" strokeWidth="13" strokeLinecap="round" />
    </g>
  );
}
