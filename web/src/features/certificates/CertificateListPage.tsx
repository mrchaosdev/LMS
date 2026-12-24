import { useQueries } from "@tanstack/react-query";
import { Link } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { Certificate, MyEnrollment } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { CertificateSheet } from "@/shared/ui/art/CertificateSheet";
import { buttonClass } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { StatusTag } from "@/shared/ui/StatusTag";
import { CopyLink } from "./CopyLink";
import { validity } from "./validity";

const TONE = { valid: "ok", expired: "wait", withdrawn: "bad", replaced: "wait" } as const;

export function CertificateListPage() {
  const list = useList<MyEnrollment>(["enrollments"], "/me/enrollments", { fixed: { state: "finished" } });
  const mine = list.rows?.filter((e) => e.certificateCode) ?? [];
  const certificates = useQueries({
    queries: mine.map((e) => ({
      queryKey: ["certificate", e.certificateCode],
      queryFn: () => api<Certificate>(`/certificates/${encodeURIComponent(e.certificateCode ?? "")}`),
    })),
  });
  if (!list.rows) return list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : <Loading rows={3} />;
  if (list.total === 0)
    return (
      <div className="grid justify-items-start gap-3 md:grid-cols-[minmax(0,1fr)_320px] md:items-center">
        <div className="grid justify-items-start gap-3">
          <h2 className="text-question">{t("cert.empty")}</h2>
          <p className="max-w-[60ch] text-muted">{t("cert.emptyHint")}</p>
          <Link to="/hoc" className={buttonClass("primary")}>
            {t("cert.emptyGo")}
          </Link>
        </div>
        <CertificateSheet className="w-full max-w-xs rounded-dialog bg-brand" />
      </div>
    );
  return (
    <>
    <ListFrame list={list}>
    <ul className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {mine.map((e, i) => {
        const certificate = certificates[i];
        const c = certificate?.data;
        const state = c && validity(c);
        const code = e.certificateCode ?? "";
        return (
          <li key={e.enrollmentId} className="grid items-center gap-4 bg-paper p-4 md:grid-cols-[220px_minmax(0,1fr)] md:p-6">
            <CertificateSheet className="w-full rounded-field bg-brand max-md:hidden md:row-span-2" />
            <div className="grid gap-1">
              <h2 className="text-question break-words">{e.courseTitle}</h2>
              <p className="break-words text-muted">{e.classTitle}</p>
              {c && state ? (
                <p className="flex flex-wrap items-center gap-x-3">
                  <StatusTag tone={TONE[state]}>{t(`cert.${state}`)}</StatusTag>
                  <span>{t("cert.issued", { date: formatDate(c.issuedAt) })}</span>
                  <span>{c.expiresOn ? t("cert.until", { date: formatDate(c.expiresOn) }) : t("cert.forever")}</span>
                </p>
              ) : certificate?.error ? (
                <ErrorState error={certificate.error} onRetry={() => void certificate.refetch()} />
              ) : (
                <Loading rows={1} />
              )}
              <p className="text-table break-all">{code}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link to={`/chung-chi/${encodeURIComponent(code)}`} state={{ fresh: true }} className={buttonClass("primary")}>
                {t("cert.open")}
              </Link>
              <CopyLink code={code} />
            </div>
          </li>
        );
      })}
    </ul>
    </ListFrame>
    <Pager list={list} />
    </>
  );
}
