import { t } from "@/shared/i18n";
import { Ground, Pipe } from "./parts";
import { AssessorFigure } from "./Assessor";

type Props = { className?: string; viewBox?: string; preserveAspectRatio?: string };

export function FactoryScene({ className = "", viewBox = "0 0 1452 540", preserveAspectRatio = "xMidYMax meet" }: Props) {
  return (
    <svg className={className} viewBox={viewBox} preserveAspectRatio={preserveAspectRatio} role="img" aria-label={t("art.factory")}>
      <g className="sun">
        <circle className="fill-signal" cx="1180" cy="150" r="86" />
      </g>
      <g className="far">
        <path className="fill-steel" d="M560 440V250L660 190V250L760 190V250L860 190V250L960 190V440Z" />
        <rect className="fill-steel" x="1290" y="60" width="44" height="380" />
        <rect className="fill-steel" x="1350" y="120" width="34" height="320" />
      </g>
      <Pipe width={1452} />
      <g className="rise">
        <rect className="fill-brand" x="980" y="60" width="56" height="380" />
        <rect className="fill-safety" x="980" y="84" width="56" height="22" />
        <rect className="fill-safety" x="980" y="130" width="56" height="22" />
        <rect className="fill-ink" x="972" y="52" width="72" height="14" rx="3" />
      </g>
      <g className="rise">
        <path className="fill-mid" d="M1060 440V210L1170 140V210L1280 140V210L1390 140V210L1452 170V440Z" />
        <rect className="fill-surface" x="1086" y="250" width="62" height="70" rx="2" />
        <rect className="fill-mid" x="1086" y="282" width="62" height="5" />
        <rect className="fill-surface" x="1178" y="250" width="62" height="70" rx="2" />
        <rect className="fill-mid" x="1178" y="282" width="62" height="5" />
        <rect className="fill-surface" x="1270" y="250" width="62" height="70" rx="2" />
        <rect className="fill-mid" x="1270" y="282" width="62" height="5" />
        <rect className="fill-surface" x="1362" y="250" width="62" height="70" rx="2" />
        <rect className="fill-mid" x="1362" y="282" width="62" height="5" />
        <rect className="fill-ink" x="1150" y="340" width="120" height="100" rx="2" />
        <rect className="fill-brand" x="1150" y="352" width="120" height="4" />
        <rect className="fill-brand" x="1150" y="370" width="120" height="4" />
        <rect className="fill-brand" x="1150" y="388" width="120" height="4" />
        <rect className="fill-brand" x="1150" y="406" width="120" height="4" />
        <rect className="fill-brand" x="1150" y="424" width="120" height="4" />
      </g>
      <g className="rise">
        <rect className="fill-surface" x="800" y="230" width="130" height="170" rx="10" />
        <path className="fill-brand" d="M800 244Q865 170 930 244Z" />
        <rect className="fill-safety" x="800" y="290" width="130" height="10" />
        <rect className="fill-brand" x="816" y="398" width="12" height="42" />
        <rect className="fill-brand" x="902" y="398" width="12" height="42" />
        <path className="stroke-brand" d="M930 330H984" fill="none" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" />
        <rect className="fill-ink" x="786" y="258" width="14" height="5" />
        <rect className="fill-ink" x="786" y="286" width="14" height="5" />
        <rect className="fill-ink" x="786" y="314" width="14" height="5" />
        <rect className="fill-ink" x="786" y="342" width="14" height="5" />
        <rect className="fill-ink" x="786" y="370" width="14" height="5" />
        <rect className="fill-ink" x="786" y="398" width="14" height="5" />
        <rect className="fill-ink" x="782" y="240" width="6" height="200" />
      </g>
      <g transform="translate(660 440) scale(0.9)">
        <rect className="fill-brand" x="-5" y="-60" width="10" height="60" />
        <circle className="fill-mid" cx="0" cy="-92" r="40" />
        <circle className="fill-mid" cx="-24" cy="-66" r="26" />
        <circle className="fill-brand" cx="26" cy="-68" r="28" />
      </g>
      <g transform="translate(590 440) scale(0.7)">
        <rect className="fill-brand" x="-5" y="-60" width="10" height="60" />
        <circle className="fill-mid" cx="0" cy="-92" r="40" />
        <circle className="fill-mid" cx="-24" cy="-66" r="26" />
        <circle className="fill-brand" cx="26" cy="-68" r="28" />
      </g>
      <g transform="translate(720 440)">
        <path className="fill-safety" d="M-16 0L-5 -44H5L16 0Z" />
        <path className="fill-paper" d="M-11.5 -18L-8 -31H8L11.5 -18Z" />
        <rect className="fill-safety" x="-22" y="-6" width="44" height="6" rx="2" />
      </g>
      <g transform="translate(1360 440)">
        <path className="fill-safety" d="M-16 0L-5 -44H5L16 0Z" />
        <path className="fill-paper" d="M-11.5 -18L-8 -31H8L11.5 -18Z" />
        <rect className="fill-safety" x="-22" y="-6" width="44" height="6" rx="2" />
      </g>
      <rect className="fill-brand" x="20" y="366" width="6" height="74" />
      <rect className="fill-brand" x="56" y="366" width="6" height="74" />
      <rect className="fill-brand" x="92" y="366" width="6" height="74" />
      <rect className="fill-brand" x="128" y="366" width="6" height="74" />
      <rect className="fill-brand" x="164" y="366" width="6" height="74" />
      <rect className="fill-brand" x="200" y="366" width="6" height="74" />
      <rect className="fill-brand" x="236" y="366" width="6" height="74" />
      <rect className="fill-brand" x="272" y="366" width="6" height="74" />
      <rect className="fill-brand" x="308" y="366" width="6" height="74" />
      <rect className="fill-brand" x="10" y="378" width="320" height="7" />
      <rect className="fill-brand" x="10" y="408" width="320" height="7" />
      <Ground width={1452} />
      <g className="hw">
        <g transform="translate(480 440) scale(1.12)"><AssessorFigure /></g>
      </g>
    </svg>
  );
}
