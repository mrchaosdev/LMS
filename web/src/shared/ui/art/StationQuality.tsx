import { EvidenceLens, Ground, Pipe } from "./parts";

export function StationQuality() {
  return (
    <svg viewBox="0 -20 900 560" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <Pipe width={900} />
      <rect className="fill-surface" x="120" y="120" width="700" height="276" />
      <rect className="fill-steel" x="148" y="148" width="88" height="54" rx="2" />
      <rect className="fill-steel" x="260" y="148" width="88" height="54" rx="2" />
      <rect className="fill-steel" x="372" y="148" width="88" height="54" rx="2" />
      <rect className="fill-steel" x="484" y="148" width="88" height="54" rx="2" />
      <rect className="fill-steel" x="596" y="148" width="88" height="54" rx="2" />
      <rect className="fill-steel" x="708" y="148" width="88" height="54" rx="2" />
      <g>
        <rect className="fill-brand" x="250" y="60" width="14" height="90" />
        <rect className="fill-brand" x="560" y="60" width="14" height="90" />
        <rect className="fill-brand" x="230" y="50" width="364" height="18" rx="4" />
      </g>
      <rect className="fill-brand" x="180" y="330" width="620" height="26" rx="13" />
      <circle className="roll fill-steel" cx="204" cy="343" r="8" />
      <circle className="roll fill-steel" cx="286" cy="343" r="8" />
      <circle className="roll fill-steel" cx="368" cy="343" r="8" />
      <circle className="roll fill-steel" cx="450" cy="343" r="8" />
      <circle className="roll fill-steel" cx="532" cy="343" r="8" />
      <circle className="roll fill-steel" cx="614" cy="343" r="8" />
      <circle className="roll fill-steel" cx="696" cy="343" r="8" />
      <circle className="roll fill-steel" cx="778" cy="343" r="8" />
      <rect className="fill-brand" x="230" y="356" width="18" height="84" />
      <rect className="fill-brand" x="460" y="356" width="18" height="84" />
      <rect className="fill-brand" x="690" y="356" width="18" height="84" />
      <g className="mv belt">
        <rect className="fill-signal" x="220" y="262" width="76" height="68" rx="4" />
        <rect className="fill-signal-shade" x="248" y="262" width="20" height="68" />
        <rect className="fill-mid" x="390" y="262" width="76" height="68" rx="4" />
        <rect className="fill-steel" x="418" y="262" width="20" height="68" />
        <rect className="fill-safety" x="560" y="262" width="76" height="68" rx="4" />
        <path className="stroke-ink" d="M572 274L624 318M624 274L572 318" fill="none" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <rect className="fill-mid" x="730" y="262" width="76" height="68" rx="4" />
        <rect className="fill-steel" x="758" y="262" width="20" height="68" />
      </g>
      <g className="mv arm">
        <rect className="fill-ink" x="586" y="68" width="24" height="70" />
        <path className="fill-ink" d="M566 138H630L616 168H580Z" />
        <rect className="fill-safety" x="592" y="168" width="12" height="30" />
      </g>
      <g transform="translate(770 440)">
        <g className="leg back">
          <rect className="fill-ink" x="-15" y="-92" width="17" height="84" rx="6" />
          <rect className="fill-ink" x="-15" y="-14" width="27" height="14" rx="4" />
        </g>
        <g className="leg front">
          <rect className="fill-brand" x="-3" y="-92" width="17" height="84" rx="6" />
          <rect className="fill-ink" x="-3" y="-14" width="28" height="14" rx="4" />
        </g>
        <rect className="fill-mid" x="-23" y="-156" width="46" height="72" rx="12" />
        <rect className="fill-surface" x="-23" y="-122" width="46" height="8" />
        <rect className="fill-surface" x="-23" y="-104" width="46" height="8" />
        <circle className="fill-skin" cx="3" cy="-174" r="16" />
        <g transform="translate(2 -180) scale(0.82)">
          <path className="fill-paper" d="M-22 0C-22 -17 -13 -25 0 -25S22 -17 22 0Z" />
          <rect className="fill-paper" x="-28" y="-3" width="58" height="7" rx="3" />
          <rect className="fill-ink" x="-4" y="-28" width="8" height="24" rx="3" />
        </g>
        <path className="stroke-brand" d="M-4 -142L6 -108L10 -92" fill="none" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <EvidenceLens cx={598} cy={296} r={58} />
      <Ground width={900} />
    </svg>
  );
}
