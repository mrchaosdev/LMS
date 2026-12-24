import { HelmetShape } from "./Helmet";

export type Criterion = "lessons" | "attendance" | "practice" | "exam" | "assignment" | "profile";

function Art({ kind }: { kind: Criterion }) {
  switch (kind) {
    case "lessons":
      return (
        <g>
          <rect className="fill-mid" x="4" y="8" width="20" height="28" rx="2" />
          <rect className="fill-steel" x="24" y="8" width="20" height="28" rx="2" />
          <path className="fill-paper" d="M9 14h10v4H9zM29 14h10v4H29zM29 22h10v4H29z" />
        </g>
      );
    case "attendance":
      return (
        <g>
          <rect className="fill-safety" x="12" y="4" width="24" height="20" rx="3" />
          <rect className="fill-brand" x="10" y="26" width="28" height="7" rx="2" />
          <path className="fill-brand" d="M12 33h5v11h-5zM31 33h5v11h-5z" />
        </g>
      );
    case "practice":
      return (
        <g>
          <g transform="translate(24 36)">
            <HelmetShape kind="ready" />
          </g>
          <rect className="fill-brand" x="10" y="38" width="28" height="5" rx="2" />
        </g>
      );
    case "exam":
      return (
        <g>
          <rect className="fill-paper stroke-brand" x="8" y="4" width="30" height="40" rx="2" strokeWidth="3" />
          <circle className="fill-safety" cx="16" cy="16" r="3" />
          <circle className="fill-brand" cx="16" cy="26" r="3" />
          <circle className="fill-brand" cx="16" cy="36" r="3" />
          <path className="fill-steel" d="M22 14h12v4H22zM22 24h12v4H22zM22 34h12v4H22z" />
        </g>
      );
    case "assignment":
      return (
        <g>
          <path className="fill-paper stroke-brand" d="M9 4h22l8 8v32H9z" strokeWidth="3" />
          <path className="fill-steel" d="M15 16h16v4H15zM15 25h16v4H15z" />
          <path className="fill-safety" d="M15 36 32 19l6 6-17 17h-6z" />
        </g>
      );
    case "profile":
      return (
        <g>
          <path className="fill-signal" d="M3 12H19L23 17H45V42H3Z" />
          <rect className="fill-signal-shade" x="3" y="22" width="42" height="20" rx="2" />
        </g>
      );
  }
}

export function CriterionIcon({ kind, className = "size-9" }: { kind: Criterion; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 48 48" aria-hidden="true">
      <Art kind={kind} />
    </svg>
  );
}
