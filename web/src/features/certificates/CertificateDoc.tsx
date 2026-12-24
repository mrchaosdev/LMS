import { formatDate, t } from "@/shared/i18n";
import type { Certificate } from "@/shared/lib/types";
import { validity } from "./validity";

/** Tờ chứng chỉ để xem và in. Hết hiệu lực thì dấu trạng thái in đè lên, không ai cắt bỏ được. */
export function CertificateDoc({ certificate, className = "" }: { certificate: Certificate; className?: string }) {
  const state = validity(certificate);
  return (
    <article className={`day relative grid w-full grid-cols-[12px_minmax(0,1fr)] border border-control bg-paper md:grid-cols-[28px_minmax(0,1fr)] print:h-[184mm] print:break-inside-avoid print:border-2 print:border-ink ${className}`}>
      <div className="bg-safety" aria-hidden="true" />
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6 p-5 md:p-10 print:content-between print:gap-3 print:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <p className="font-bold">{t("app.full")}</p>
          <p className="rounded-field border-2 border-ink px-3 font-bold">{t("art.specimen")}</p>
        </div>
        <h2 className="text-question font-bold text-balance break-words text-brand">{t("cert.heading")}</h2>
        <div>
          <p className="text-muted">{t("cert.to")}</p>
          <p className="title-display break-words">{certificate.fullName}</p>
        </div>
        <div>
          <p className="text-muted">{t("cert.course")}</p>
          <p className="text-question font-bold break-words">{certificate.courseTitle}</p>
        </div>
        {state !== "valid" && <p className="justify-self-start border-4 border-bad px-4 py-1 text-question font-bold text-bad">{t(`cert.${state}`)}</p>}
        <div className="grid items-end gap-4 border-t-6 border-signal pt-4 sm:grid-cols-[minmax(0,1fr)_auto] print:grid-cols-[minmax(0,1fr)_auto] print:pt-2">
          <dl className="grid min-w-0 gap-1">
            <div>
              <dt className="sr-only">{t("cert.code")}</dt>
              <dd className="font-bold break-all">
                {t("cert.code")}: {certificate.publicCode}
              </dd>
            </div>
            <dd>{t("cert.issued", { date: formatDate(certificate.issuedAt) })}</dd>
            <dd>{certificate.expiresOn ? t("cert.until", { date: formatDate(certificate.expiresOn) }) : t("cert.forever")}</dd>
          </dl>
          <figure className="grid justify-items-center gap-1">
            <img src={`/api/certificates/${encodeURIComponent(certificate.publicCode)}/qr.svg`} alt={t("cert.qr")} className="size-28" />
            <figcaption className="max-w-40 text-center text-table">{t("cert.verify")}</figcaption>
          </figure>
        </div>
      </div>
    </article>
  );
}
