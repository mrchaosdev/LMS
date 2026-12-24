import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useLocation, useNavigate, useParams } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import { api, ApiError } from "@/shared/lib/api";
import type { Certificate } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Field } from "@/shared/ui/Field";
import { Loading } from "@/shared/ui/Loading";
import { CertificateDoc } from "./CertificateDoc";
import { CopyLink } from "./CopyLink";
import { validity, type Validity } from "./validity";

const EDGE: Record<Validity, string> = { valid: "border-ok", expired: "border-signal", withdrawn: "border-bad", replaced: "border-signal" };

function Lookup({ initial }: { initial: string }) {
  const navigate = useNavigate();
  const [code, setCode] = useState(initial);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (code.trim()) void navigate(`/chung-chi/${encodeURIComponent(code.trim())}`);
  };
  return (
    <form role="search" className="flex flex-wrap items-end gap-2 print:hidden" onSubmit={submit}>
      <div className="min-w-0 flex-1 basis-64">
        <Field label={t("cert.lookup")} autoComplete="off" spellCheck={false} maxLength={64} value={code} onChange={(e) => setCode(e.target.value)} />
      </div>
      <Button type="submit">{t("cert.lookupGo")}</Button>
    </form>
  );
}

export function VerifyPage() {
  const { code = "" } = useParams();
  const fresh = (useLocation().state as { fresh?: boolean } | null)?.fresh === true;
  // Số sai độ dài thì chắc chắn không có, khỏi hỏi máy chủ.
  const possible = code.length >= 20 && code.length <= 64;
  const query = useQuery({
    queryKey: ["certificate", code],
    queryFn: ({ signal }) => api<Certificate>(`/certificates/${encodeURIComponent(code)}`, { signal, quiet: true }),
    enabled: possible,
  });
  const error = query.error;
  const missing = !possible || (error instanceof ApiError && error.status === 404);
  const c = query.data;
  const state = c && validity(c);

  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6 px-4 py-8 print:max-w-none print:p-0">
      <Lookup key={code} initial={code} />
      <div role="status" className="print:hidden">
        {missing ? (
          <div className="border-l-12 border-bad pl-4">
            <h1 className="title-display">{t("cert.notFound")}</h1>
            <p className="max-w-[60ch]">{t("cert.notFound.hint")}</p>
          </div>
        ) : c && state ? (
          <div className={`border-l-12 pl-4 ${EDGE[state]}`}>
            <h1 className="title-display">{t(`cert.${state}`)}</h1>
            <p className="max-w-[60ch]">{t(`cert.${state}.hint`, { date: c.expiresOn ? formatDate(c.expiresOn) : "" })}</p>
          </div>
        ) : error instanceof ApiError && error.status === 429 ? (
          <p className="font-semibold text-wait">{t("cert.tooMany")}</p>
        ) : error ? (
          <ErrorState error={error} onRetry={() => void query.refetch()} />
        ) : (
          <Loading rows={4} />
        )}
      </div>
      {c && !missing && (
        <>
          <CertificateDoc certificate={c} className={fresh && state === "valid" ? "settle" : ""} />
          <div className="flex flex-wrap gap-3 print:hidden">
            {state === "valid" && (
              <Button look="cta" onClick={() => window.print()}>
                {t("cert.print")}
              </Button>
            )}
            <CopyLink code={c.publicCode} />
          </div>
          <p className="text-table text-muted print:hidden">{t("cert.wrongName")}</p>
        </>
      )}
    </div>
  );
}
