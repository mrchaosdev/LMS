import { EvidenceLens, Ground, Pipe } from "./parts";

export function StationSafety() {
  return (
    <svg viewBox="0 -20 900 560" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <Pipe width={900} />
      <rect className="fill-surface" x="330" y="60" width="470" height="336" />
      <rect className="fill-steel" x="362" y="92" width="70" height="58" rx="2" />
      <rect className="fill-steel" x="470" y="92" width="70" height="58" rx="2" />
      <rect className="fill-steel" x="578" y="92" width="70" height="58" rx="2" />
      <rect className="fill-steel" x="686" y="92" width="70" height="58" rx="2" />
      <rect className="fill-steel" x="362" y="192" width="70" height="58" rx="2" />
      <rect className="fill-steel" x="470" y="192" width="70" height="58" rx="2" />
      <rect className="fill-steel" x="578" y="192" width="70" height="58" rx="2" />
      <rect className="fill-steel" x="686" y="192" width="70" height="58" rx="2" />
      <rect className="fill-steel" x="362" y="292" width="70" height="58" rx="2" />
      <rect className="fill-steel" x="470" y="292" width="70" height="58" rx="2" />
      <rect className="fill-steel" x="578" y="292" width="70" height="58" rx="2" />
      <rect className="fill-steel" x="686" y="292" width="70" height="58" rx="2" />
      <rect className="fill-ink" x="300" y="40" width="10" height="400" />
      <rect className="fill-ink" x="440" y="40" width="10" height="400" />
      <rect className="fill-ink" x="580" y="40" width="10" height="400" />
      <rect className="fill-ink" x="720" y="40" width="10" height="400" />
      <rect className="fill-signal" x="290" y="150" width="450" height="14" rx="2" />
      <rect className="fill-signal" x="290" y="250" width="450" height="14" rx="2" />
      <rect className="fill-signal" x="290" y="350" width="450" height="14" rx="2" />
      <path className="stroke-brand" d="M305 440L445 264M445 440L585 264M585 440L725 264" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="stroke-ink" d="M305 116H725" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <g>
        <rect className="fill-safety" x="214" y="150" width="44" height="7" rx="2" />
        <rect className="fill-safety" x="214" y="182" width="44" height="7" rx="2" />
        <rect className="fill-safety" x="214" y="214" width="44" height="7" rx="2" />
        <rect className="fill-safety" x="214" y="246" width="44" height="7" rx="2" />
        <rect className="fill-safety" x="214" y="278" width="44" height="7" rx="2" />
        <rect className="fill-safety" x="214" y="310" width="44" height="7" rx="2" />
        <rect className="fill-safety" x="214" y="342" width="44" height="7" rx="2" />
        <rect className="fill-safety" x="214" y="374" width="44" height="7" rx="2" />
        <rect className="fill-safety" x="214" y="406" width="44" height="7" rx="2" />
        <rect className="fill-safety" x="208" y="130" width="9" height="310" rx="3" />
        <rect className="fill-safety" x="255" y="130" width="9" height="310" rx="3" />
      </g>
      <g transform="translate(520 150) scale(0.78)">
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
        <path className="stroke-brand" d="M-4 -142L6 -108L10 -92" fill="none" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <path className="stroke-ink" d="M520 30L528 44" fill="none" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <g className="mv rope">
        <path className="stroke-ink" d="M522 42C540 10 600 10 640 30" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
        <circle className="fill-ink" cx="640" cy="36" r="9" />
      </g>
      <g transform="translate(120 440)">
        <path className="fill-safety" d="M-16 0L-5 -44H5L16 0Z" />
        <path className="fill-paper" d="M-11.5 -18L-8 -31H8L11.5 -18Z" />
        <rect className="fill-safety" x="-22" y="-6" width="44" height="6" rx="2" />
      </g>
      <g transform="translate(800 440)">
        <path className="fill-safety" d="M-16 0L-5 -44H5L16 0Z" />
        <path className="fill-paper" d="M-11.5 -18L-8 -31H8L11.5 -18Z" />
        <rect className="fill-safety" x="-22" y="-6" width="44" height="6" rx="2" />
      </g>
      <rect className="fill-paper" x="96" y="250" width="96" height="122" rx="3" />
      <rect className="fill-brand" x="136" y="372" width="14" height="68" />
      <path className="fill-signal" d="M144 268L176 324H112Z" />
      <rect className="fill-ink" x="141" y="284" width="6" height="22" />
      <circle className="fill-ink" cx="144" cy="314" r="4" />
      <rect className="fill-steel" x="112" y="340" width="64" height="7" />
      <rect className="fill-steel" x="112" y="354" width="44" height="7" />
      <EvidenceLens cx={640} cy={36} r={38} />
      <Ground width={900} />
    </svg>
  );
}
