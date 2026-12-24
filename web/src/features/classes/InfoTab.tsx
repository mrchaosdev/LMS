import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import type { ClassDetail } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { KindIcon } from "@/shared/ui/EvidenceTag";
import { ReasonDialog } from "@/shared/ui/ReasonDialog";
import { ClassForm } from "./ClassForm";
import { classKey } from "./queries";
import { Sessions } from "./Sessions";

export function InfoTab({ detail }: { detail: ClassDetail }) {
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [notice, setNotice] = useState("");
  const manage = detail.myRoles.includes("coordinator") && !detail.cancelled;
  const saved = (message: string) => {
    setEditing(false);
    setCancelling(false);
    setNotice(message);
    void client.invalidateQueries({ queryKey: classKey(detail.id) });
    void client.invalidateQueries({ queryKey: ["classes"] });
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <p role="status" className={notice ? "border-l-8 border-ok bg-paper p-3 font-semibold break-words" : "sr-only"}>
        {notice}
      </p>
      {manage &&
        (editing ? (
          <ClassForm detail={detail} onDone={() => saved(t("cls.edit.done"))} onCancel={() => setEditing(false)} />
        ) : (
          <Button
            className="justify-self-start"
            onClick={() => {
              setNotice("");
              setEditing(true);
            }}
          >
            {t("cls.edit.start")}
          </Button>
        ))}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Sessions detail={detail} manage={manage} onDone={saved} />
        <div className="grid gap-8">
          <section aria-labelledby="criteria">
            <h2 id="criteria" className="pb-2 text-section">
              {t("cls.info.criteria")}
            </h2>
            <ul>
              {[...detail.criteria]
                .sort((a, b) => a.position - b.position)
                .map((c) => (
                  <li key={c.id} className="flex items-center gap-3 border-t border-line py-2">
                    <KindIcon kind={c.kind} />
                    <span className="break-words">
                      {c.label}
                      {!c.required && <span className="block text-table text-muted">{t("crit.optional")}</span>}
                    </span>
                  </li>
                ))}
            </ul>
          </section>
          <section aria-labelledby="staff">
            <h2 id="staff" className="pb-2 text-section">
              {t("cls.info.staff")}
            </h2>
            <ul>
              {detail.staff.map((s) => (
                <li key={`${s.email}-${s.role}`} className="border-t border-line py-2 break-words">
                  <b>{s.fullName}</b>, {t(`role.${s.role}`).toLocaleLowerCase()}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
      {manage && (
        <section aria-labelledby="cancel-class" className="grid justify-items-start gap-2 border-t-2 border-ink pt-4">
          <h2 id="cancel-class" className="text-section">
            {t("cls.cancel.start")}
          </h2>
          {detail.counts.released > 0 ? (
            <p>{t("cls.cancel.blocked", { n: detail.counts.released })}</p>
          ) : (
            <Button onClick={() => setCancelling(true)}>{t("cls.cancel.start")}</Button>
          )}
        </section>
      )}
      {cancelling && (
        <ReasonDialog
          title={t("cls.cancel.title", { code: detail.code })}
          submit={t("cls.cancel.submit")}
          onClose={() => setCancelling(false)}
          run={(reason) => api(`/classes/${detail.id}/cancel`, { method: "POST", body: { reason } })}
          explain={(e) => (e instanceof ApiError && e.code === "already_released" ? t("cls.cancel.released") : errorText(e))}
          onDone={() => saved(t("cls.cancel.done"))}
        >
          <ul className="list-disc pl-5">
            <li>{t("cls.cancel.mail", { n: detail.counts.enrolled })}</li>
            {detail.counts.reserved > 0 && <li>{t("cls.cancel.reserved", { n: detail.counts.reserved })}</li>}
            <li>{t("cls.cancel.lock")}</li>
            <li className="font-semibold">{t("cls.cancel.final")}</li>
          </ul>
        </ReasonDialog>
      )}
    </div>
  );
}
