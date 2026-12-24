import { EvidenceLens, Ground, Pipe } from "./parts";

export function StationAutomotive() {
  return (
    <svg viewBox="0 -20 900 560" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <Pipe width={900} />
      <rect className="fill-paper" x="70" y="70" width="250" height="186" rx="4" />
      <rect className="fill-mid" x="70" y="70" width="250" height="28" rx="4" />
      <path className="stroke-brand" d="M100 220C110 170 150 170 170 150H230C260 160 270 190 292 194V220Z" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle className="fill-paper stroke-brand" cx="138" cy="220" r="16" strokeWidth="5" />
      <circle className="fill-paper stroke-brand" cx="254" cy="220" r="16" strokeWidth="5" />
      <rect className="fill-safety" x="250" y="234" width="58" height="14" rx="2" />
      <rect className="fill-brand" x="110" y="256" width="10" height="184" />
      <rect className="fill-brand" x="270" y="256" width="10" height="184" />
      <rect className="fill-brand" x="390" y="372" width="390" height="20" rx="4" />
      <rect className="fill-ink" x="450" y="392" width="26" height="48" />
      <rect className="fill-ink" x="690" y="392" width="26" height="48" />
      <path className="fill-safety" d="M400 340C400 290 440 286 484 278C520 226 560 216 620 216C690 216 716 250 742 284C770 290 782 306 782 344Q782 356 770 356H412Q400 356 400 340Z" />
      <path className="fill-surface" d="M514 278C540 244 566 238 594 238V278ZM610 238C668 236 690 256 708 278H610Z" />
      <circle className="fill-ink" cx="476" cy="354" r="38" />
      <circle className="fill-steel" cx="476" cy="354" r="17" />
      <circle className="fill-ink" cx="706" cy="354" r="38" />
      <circle className="fill-steel" cx="706" cy="354" r="17" />
      <g className="mv robot">
        <rect className="fill-brand" x="836" y="60" width="30" height="60" />
        <path className="stroke-signal" d="M850 116L800 150L762 214" fill="none" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
        <circle className="fill-ink" cx="850" cy="116" r="17" />
        <circle className="fill-ink" cx="800" cy="150" r="15" />
        <path className="fill-ink" d="M750 206L776 216L758 240Z" />
        <circle className="led fill-paper" cx="757" cy="244" r="7" />
      </g>
      <EvidenceLens cx={280} cy={238} r={50} />
      <Ground width={900} />
    </svg>
  );
}
