import { EvidenceLens, Ground, Pipe } from "./parts";

export function StationEnvironment() {
  return (
    <svg viewBox="0 -20 900 560" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <Pipe width={900} />
      <rect className="fill-brand" x="60" y="250" width="74" height="190" />
      <rect className="fill-ink" x="52" y="240" width="90" height="16" rx="3" />
      <rect className="fill-surface" x="170" y="300" width="250" height="96" />
      <rect className="fill-mid" x="160" y="288" width="270" height="16" rx="4" />
      <rect className="fill-steel" x="190" y="304" width="6" height="92" />
      <rect className="fill-steel" x="248" y="304" width="6" height="92" />
      <rect className="fill-steel" x="306" y="304" width="6" height="92" />
      <rect className="fill-steel" x="364" y="304" width="6" height="92" />
      <g className="mv rot">
        <rect className="fill-brand" x="292" y="196" width="10" height="96" />
        <rect className="fill-safety" x="232" y="200" width="130" height="12" rx="5" />
      </g>
      <path className="stroke-mid" d="M430 340H540V390" fill="none" strokeWidth="26" strokeLinecap="round" strokeLinejoin="round" />
      <rect className="fill-ink" x="526" y="366" width="30" height="14" rx="3" />
      <g className="mv drop">
        <path className="fill-steel" d="M541 392C541 392 528 410 528 418A13 13 0 0 0 554 418C554 410 541 392 541 392Z" />
      </g>
      <path className="fill-mid" d="M470 440C500 420 530 428 560 432S620 420 650 430S720 422 750 430S800 424 820 440V470H470Z" />
      <path className="stroke-steel" d="M500 450H590M620 454H690M720 448H780" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <rect className="fill-paper" x="690" y="240" width="150" height="130" rx="4" />
      <rect className="fill-brand" x="706" y="256" width="118" height="62" rx="2" />
      <path className="stroke-signal" d="M716 300L740 288L762 296L784 272L812 280" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <rect className="fill-steel" x="706" y="330" width="70" height="8" rx="3" />
      <rect className="fill-steel" x="706" y="346" width="96" height="8" rx="3" />
      <rect className="fill-brand" x="756" y="370" width="16" height="56" />
      <g transform="translate(430 440) scale(0.0001)">
        <rect className="fill-brand" x="-5" y="-60" width="10" height="60" />
        <circle className="fill-mid" cx="0" cy="-92" r="40" />
        <circle className="fill-mid" cx="-24" cy="-66" r="26" />
        <circle className="fill-brand" cx="26" cy="-68" r="28" />
      </g>
      <g transform="translate(860 440) scale(0.9)">
        <rect className="fill-brand" x="-5" y="-60" width="10" height="60" />
        <circle className="fill-mid" cx="0" cy="-92" r="40" />
        <circle className="fill-mid" cx="-24" cy="-66" r="26" />
        <circle className="fill-brand" cx="26" cy="-68" r="28" />
      </g>
      <EvidenceLens cx={541} cy={384} r={42} />
      <Ground width={900} />
    </svg>
  );
}
