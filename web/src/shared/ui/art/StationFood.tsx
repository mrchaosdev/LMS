import { EvidenceLens, Ground, Pipe } from "./parts";

export function StationFood() {
  return (
    <svg viewBox="0 -20 900 560" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <Pipe width={900} />
      <rect className="fill-surface" x="60" y="120" width="100" height="280" rx="16" />
      <rect className="fill-steel" x="60" y="170" width="100" height="8" />
      <rect className="fill-steel" x="60" y="300" width="100" height="8" />
      <path className="fill-mid" d="M60 134Q110 66 160 134Z" />
      <rect className="fill-brand" x="80" y="398" width="10" height="42" />
      <rect className="fill-brand" x="130" y="398" width="10" height="42" />
      <rect className="fill-paper" x="82" y="190" width="14" height="96" rx="4" />
      <rect className="fill-surface" x="178" y="120" width="100" height="280" rx="16" />
      <rect className="fill-steel" x="178" y="170" width="100" height="8" />
      <rect className="fill-steel" x="178" y="300" width="100" height="8" />
      <path className="fill-mid" d="M178 134Q228 66 278 134Z" />
      <rect className="fill-brand" x="198" y="398" width="10" height="42" />
      <rect className="fill-brand" x="248" y="398" width="10" height="42" />
      <rect className="fill-paper" x="200" y="190" width="14" height="96" rx="4" />
      <rect className="fill-surface" x="296" y="120" width="100" height="280" rx="16" />
      <rect className="fill-steel" x="296" y="170" width="100" height="8" />
      <rect className="fill-steel" x="296" y="300" width="100" height="8" />
      <path className="fill-mid" d="M296 134Q346 66 396 134Z" />
      <rect className="fill-brand" x="316" y="398" width="10" height="42" />
      <rect className="fill-brand" x="366" y="398" width="10" height="42" />
      <rect className="fill-paper" x="318" y="190" width="14" height="96" rx="4" />
      <path className="stroke-mid" d="M110 90V64H480V150" fill="none" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" />
      <rect className="fill-mid" x="450" y="110" width="300" height="330" rx="4" />
      <rect className="fill-paper" x="476" y="140" width="248" height="300" rx="4" />
      <rect className="fill-surface" x="500" y="166" width="200" height="250" rx="3" />
      <rect className="fill-ink" x="690" y="280" width="14" height="64" rx="5" />
      <rect className="fill-ink" x="770" y="170" width="84" height="128" rx="6" />
      <rect className="fill-surface" x="782" y="184" width="60" height="44" rx="3" />
      <text className="fill-ink" x="812" y="215" textAnchor="middle" fontSize="24" fontWeight="700">4 °C</text>
      <circle className="fill-signal" cx="794" cy="250" r="8" />
      <circle className="led fill-safety" cx="818" cy="250" r="8" />
      <rect className="fill-mid" x="782" y="270" width="60" height="8" rx="3" />
      <g className="mv flake">
        <path className="stroke-mid" d="M600 206V286M565 226L635 266M635 226L565 266" fill="none" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <rect className="fill-signal" x="560" y="372" width="34" height="44" rx="4" />
      <rect className="fill-brand" x="568" y="360" width="18" height="14" rx="2" />
      <rect className="fill-safety" x="604" y="372" width="34" height="44" rx="4" />
      <rect className="fill-brand" x="612" y="360" width="18" height="14" rx="2" />
      <rect className="fill-signal" x="648" y="372" width="34" height="44" rx="4" />
      <rect className="fill-brand" x="656" y="360" width="18" height="14" rx="2" />
      <EvidenceLens cx={812} cy={206} r={54} />
      <Ground width={900} />
    </svg>
  );
}
