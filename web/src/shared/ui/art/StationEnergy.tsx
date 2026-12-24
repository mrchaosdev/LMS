import { EvidenceLens, Ground, Pipe } from "./parts";

export function StationEnergy() {
  return (
    <svg viewBox="0 -20 900 560" preserveAspectRatio="xMidYMin slice" aria-hidden="true">
      <Pipe width={900} />
      <path className="stroke-brand" d="M660 440L700 60L740 440M672 330H728M682 230H718M640 110H760M650 150H750M672 330L718 230M728 330L682 230M682 230L712 150M718 230L688 150" fill="none" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <path className="stroke-brand" d="M0 90C200 180 460 170 640 110M760 110C820 130 870 126 900 120" fill="none" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <rect className="fill-mid" x="110" y="220" width="220" height="220" rx="6" />
      <rect className="fill-brand" x="130" y="240" width="18" height="120" rx="3" />
      <rect className="fill-brand" x="162" y="240" width="18" height="120" rx="3" />
      <rect className="fill-brand" x="194" y="240" width="18" height="120" rx="3" />
      <rect className="fill-brand" x="226" y="240" width="18" height="120" rx="3" />
      <rect className="fill-brand" x="258" y="240" width="18" height="120" rx="3" />
      <rect className="fill-brand" x="290" y="240" width="18" height="120" rx="3" />
      <rect className="fill-surface" x="146" y="176" width="20" height="44" rx="3" />
      <circle className="fill-safety" cx="156" cy="172" r="14" />
      <rect className="fill-surface" x="208" y="176" width="20" height="44" rx="3" />
      <circle className="fill-safety" cx="218" cy="172" r="14" />
      <rect className="fill-surface" x="270" y="176" width="20" height="44" rx="3" />
      <circle className="fill-safety" cx="280" cy="172" r="14" />
      <rect className="fill-surface" x="370" y="250" width="190" height="190" rx="6" />
      <circle className="fill-paper stroke-brand" cx="465" cy="334" r="62" strokeWidth="9" />
      <path className="stroke-ink" d="M419 334L411 334" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="stroke-ink" d="M425.16283142591584 311L418.2346281956403 307" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="stroke-ink" d="M442 294.16283142591584L438 287.2346281956403" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="stroke-ink" d="M465 288L465 280" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="stroke-ink" d="M487.99999999999994 294.1628314259158L491.99999999999994 287.2346281956403" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="stroke-ink" d="M504.8371685740842 311L511.7653718043597 307" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path className="stroke-ink" d="M511 334L519 334" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <g className="mv needle">
        <path className="stroke-safety" d="M465 334L502 304" fill="none" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round" />
      </g>
      <circle className="fill-ink" cx="465" cy="334" r="9" />
      <rect className="fill-steel" x="430" y="412" width="70" height="12" rx="3" />
      <path className="fill-brand" d="M776 440h0" />
      <path className="fill-brand" d="M780 440h0" />
      <path className="fill-brand" d="M784 440h0" />
      <path className="fill-brand" d="M770 420L800 330H896L866 420Z" />
      <path className="stroke-steel" d="M785 375H881M818 330L796 420M848 330L832 420" fill="none" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <rect className="fill-ink" x="820" y="420" width="10" height="22" />
      <EvidenceLens cx={465} cy={334} r={88} />
      <Ground width={900} />
    </svg>
  );
}
