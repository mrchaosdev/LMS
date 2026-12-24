import { t } from "@/shared/i18n";

export function CertificateSheet({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 420 300" aria-hidden="true">
      <rect className="fill-paper" x="20" y="16" width="380" height="268" rx="6" />
      <rect className="fill-safety" x="20" y="16" width="16" height="268" />
      <rect className="fill-brand" x="64" y="50" width="190" height="14" rx="3" />
      <rect className="fill-steel" x="64" y="84" width="250" height="8" rx="3" />
      <rect className="fill-steel" x="64" y="104" width="210" height="8" rx="3" />
      <rect className="fill-steel" x="64" y="124" width="230" height="8" rx="3" />
      <rect className="fill-ink" x="64" y="220" width="110" height="6" rx="2" />
      <path className="stroke-brand" d="M70 208C86 180 96 214 110 196S140 206 160 190" fill="none" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <rect className="fill-ink" x="290" y="172" width="10" height="10" />
      <rect className="fill-ink" x="300" y="172" width="10" height="10" />
      <rect className="fill-ink" x="310" y="172" width="10" height="10" />
      <rect className="fill-ink" x="320" y="172" width="10" height="10" />
      <rect className="fill-ink" x="350" y="172" width="10" height="10" />
      <rect className="fill-ink" x="360" y="172" width="10" height="10" />
      <rect className="fill-ink" x="370" y="172" width="10" height="10" />
      <rect className="fill-ink" x="290" y="182" width="10" height="10" />
      <rect className="fill-ink" x="310" y="182" width="10" height="10" />
      <rect className="fill-ink" x="340" y="182" width="10" height="10" />
      <rect className="fill-ink" x="350" y="182" width="10" height="10" />
      <rect className="fill-ink" x="370" y="182" width="10" height="10" />
      <rect className="fill-ink" x="290" y="192" width="10" height="10" />
      <rect className="fill-ink" x="300" y="192" width="10" height="10" />
      <rect className="fill-ink" x="310" y="192" width="10" height="10" />
      <rect className="fill-ink" x="350" y="192" width="10" height="10" />
      <rect className="fill-ink" x="360" y="192" width="10" height="10" />
      <rect className="fill-ink" x="370" y="192" width="10" height="10" />
      <rect className="fill-ink" x="290" y="202" width="10" height="10" />
      <rect className="fill-ink" x="320" y="202" width="10" height="10" />
      <rect className="fill-ink" x="350" y="202" width="10" height="10" />
      <rect className="fill-ink" x="310" y="212" width="10" height="10" />
      <rect className="fill-ink" x="340" y="212" width="10" height="10" />
      <rect className="fill-ink" x="370" y="212" width="10" height="10" />
      <rect className="fill-ink" x="290" y="232" width="10" height="10" />
      <rect className="fill-ink" x="300" y="232" width="10" height="10" />
      <rect className="fill-ink" x="310" y="232" width="10" height="10" />
      <rect className="fill-ink" x="320" y="232" width="10" height="10" />
      <rect className="fill-ink" x="350" y="232" width="10" height="10" />
      <rect className="fill-ink" x="290" y="242" width="10" height="10" />
      <rect className="fill-ink" x="310" y="242" width="10" height="10" />
      <rect className="fill-ink" x="340" y="242" width="10" height="10" />
      <rect className="fill-ink" x="370" y="242" width="10" height="10" />
      <rect className="fill-ink" x="290" y="252" width="10" height="10" />
      <rect className="fill-ink" x="300" y="252" width="10" height="10" />
      <rect className="fill-ink" x="310" y="252" width="10" height="10" />
      <text className="fill-muted" x="200" y="272" textAnchor="middle" fontSize="16">{t("art.specimen")}</text>
    </svg>
  );
}
