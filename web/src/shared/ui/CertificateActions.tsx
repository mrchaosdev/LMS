import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { Certificate } from "@/shared/lib/types";
import { ReasonForm } from "./ReasonForm";

export function CertificateActions({ code, name, canWithdraw }: { code: string; name: string; canWithdraw: boolean }) {
  const client = useQueryClient();
  const key = ["certificate", code];
  const certificate = useQuery({ queryKey: key, queryFn: ({ signal }) => api<Certificate>(`/certificates/${encodeURIComponent(code)}`, { signal }) });
  const status = certificate.data?.status;
  return (
    <div className="grid gap-2 border-t border-line pt-3">
      <p className="font-bold">{t("cls.cert")}</p>
      <p className="text-table break-all">{code}</p>
      {status === "withdrawn" && <p className="font-semibold text-bad">{t("cls.cert.withdrawn")}</p>}
      {status === "replaced" && <p className="font-semibold text-wait">{t("cls.cert.replaced")}</p>}
      <Link to={`/chung-chi/${encodeURIComponent(code)}`} className="inline-flex min-h-11 items-center justify-self-start font-semibold underline underline-offset-4">
        {t("cls.cert.view")}
      </Link>
      {canWithdraw && status === "valid" && (
        <ReasonForm
          start={t("cls.withdraw.start")}
          label={t("cls.withdraw.reason")}
          hint={t("cls.withdraw.hint")}
          submit={t("cls.withdraw.submit", { name })}
          run={(reason) => api<Certificate>(`/certificates/${encodeURIComponent(code)}/withdraw`, { method: "POST", body: { reason } })}
          onDone={() => {
            void client.invalidateQueries({ queryKey: key });
            void client.invalidateQueries({ queryKey: ["admin"] });
          }}
        />
      )}
    </div>
  );
}
