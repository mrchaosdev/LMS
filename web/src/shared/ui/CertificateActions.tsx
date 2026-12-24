import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { Certificate } from "@/shared/lib/types";
import { Field } from "./Field";
import { ReasonForm } from "./ReasonForm";

export function CertificateActions({ code, name, canWithdraw }: { code: string; name: string; canWithdraw: boolean }) {
  const client = useQueryClient();
  const key = ["certificate", code];
  const certificate = useQuery({ queryKey: key, queryFn: ({ signal }) => api<Certificate>(`/certificates/${encodeURIComponent(code)}`, { signal }) });
  const status = certificate.data?.status;
  const [fixed, setFixed] = useState(name);
  const [made, setMade] = useState("");
  return (
    <div className="grid gap-2 border-t border-line pt-3">
      <p className="font-bold">{t("cls.cert")}</p>
      <p className="text-table break-all">{code}</p>
      {status === "withdrawn" && <p className="font-semibold text-bad">{t("cls.cert.withdrawn")}</p>}
      {status === "replaced" && <p className="font-semibold text-wait">{t("cls.cert.replaced")}</p>}
      <Link to={`/chung-chi/${encodeURIComponent(code)}`} className="inline-flex min-h-11 items-center justify-self-start font-semibold underline underline-offset-4">
        {t("cls.cert.view")}
      </Link>
      {made && (
        <p role="status" className="font-semibold text-ok">
          {t("reissue.done")}{" "}
          <Link to={`/chung-chi/${encodeURIComponent(made)}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
            {t("reissue.view")}
          </Link>
        </p>
      )}
      {canWithdraw && status === "valid" && (
        <ReasonForm
          start={t("reissue.start")}
          label={t("reissue.reason")}
          hint={t("reissue.hint")}
          submit={t("reissue.submit", { name: fixed })}
          extra={<Field label={t("reissue.name")} maxLength={200} value={fixed} onChange={(e) => setFixed(e.target.value)} />}
          invalid={fixed.trim() ? undefined : t("reissue.needName")}
          run={async (reason) => {
            const next = await api<Certificate>(`/certificates/${encodeURIComponent(code)}/reissue`, { method: "POST", body: { fullName: fixed.trim(), reason } });
            setMade(next.publicCode);
          }}
          onDone={() => {
            void client.invalidateQueries({ queryKey: key });
            void client.invalidateQueries({ queryKey: ["admin"] });
          }}
        />
      )}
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
