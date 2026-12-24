import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { checkPeople } from "@/shared/lib/parseList";
import type { Seat } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";

type Props = { seat: Seat; onClose: () => void; onDone: (notice: string) => void };

export function ReplaceDialog({ seat, onClose, onDone }: Props) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [checked, setChecked] = useState(false);
  const person = { email: email.trim().toLowerCase(), fullName: fullName.trim() };
  const problem = checkPeople([{ line: 1, ...person }])[0]?.problem;
  const replace = useMutation({
    mutationFn: () => api(`/seats/${seat.id}/assignee`, { method: "PUT", body: person }),
    onSuccess: () => onDone(t("seats.replaced", { email: person.email })),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!problem && !replace.isPending) replace.mutate();
  };
  const badName = checked && !person.fullName;
  const badEmail = checked && problem && (problem.key === "noEmail" || problem.key === "badEmail");
  return (
    <Dialog open onClose={onClose} title={t("seats.replaceTitle", { n: seat.position })} description={t("seats.replaceHint", { name: seat.fullName ?? "", email: seat.email ?? "" })}>
      <form className="grid gap-3" onSubmit={submit} noValidate>
        <Field label={t("assign.name")} maxLength={200} value={fullName} onChange={(e) => setFullName(e.target.value)} error={badName ? t("seats.needName") : undefined} />
        <Field label={t("assign.email")} type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} error={badEmail ? t("seats.needEmail") : undefined} />
        {replace.error && (
          <p role="alert" className="font-semibold text-bad">
            {errorText(replace.error)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" look="primary" disabled={replace.isPending}>
            {t("seats.replaceSubmit")}
          </Button>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function ReleaseDialog({ seat, onClose, onDone }: Props) {
  const name = seat.fullName ?? "";
  const release = useMutation({
    mutationFn: () => api(`/seats/${seat.id}/assignee`, { method: "DELETE" }),
    onSuccess: () => onDone(t("seats.released", { name })),
  });
  return (
    <Dialog open onClose={onClose} title={t("seats.releaseTitle", { name })} description={t("seats.releaseHint", { email: seat.email ?? "" })}>
      {release.error && (
        <p role="alert" className="mb-3 font-semibold text-bad">
          {errorText(release.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button look="primary" disabled={release.isPending} onClick={() => release.mutate()}>
          {t("seats.releaseSubmit")}
        </Button>
        <Button onClick={onClose}>{t("seats.releaseKeep")}</Button>
      </div>
    </Dialog>
  );
}
