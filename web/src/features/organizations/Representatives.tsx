import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { checkPeople } from "@/shared/lib/parseList";
import { useIsAdmin } from "@/shared/lib/session";
import type { OrganizationDetail } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";

type Props = { org: OrganizationDetail; onSaved: (org: OrganizationDetail, notice: string) => void };
type Person = { email: string; fullName: string };

const put = (id: string, people: Person[]) =>
  api<OrganizationDetail>(`/organizations/${id}/representatives`, { method: "PUT", body: { people: people.map(({ email, fullName }) => ({ email, fullName })) } });

function AddForm({ org, onSaved, onCancel }: Props & { onCancel: () => void }) {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [checked, setChecked] = useState(false);
  const person = { email: email.trim().toLowerCase(), fullName: fullName.trim() };
  const problem = checkPeople([{ line: 1, ...person }])[0]?.problem;
  const badEmail = problem && (problem.key === "noEmail" || problem.key === "badEmail");
  const exists = org.representatives.some((r) => r.email.toLowerCase() === person.email);
  const add = useMutation({
    mutationFn: () => put(org.id, [...org.representatives, person]),
    onSuccess: (next) => onSaved(next, t("org.rep.added", { email: person.email })),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!problem && !exists && !add.isPending) add.mutate();
  };
  return (
    <form className="grid gap-3" onSubmit={submit} noValidate>
      <Field label={t("org.rep.name")} maxLength={200} autoFocus value={fullName} onChange={(e) => setFullName(e.target.value)} error={checked && !person.fullName ? t("org.rep.needName") : undefined} />
      <Field
        label={t("org.rep.email")}
        type="email"
        maxLength={254}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={checked && badEmail ? t("org.rep.needEmail") : checked && exists ? t("org.rep.exists") : undefined}
      />
      {add.error && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(add.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" look="primary" disabled={add.isPending}>
          {t("org.rep.addSubmit")}
        </Button>
        <Button onClick={onCancel}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}

function RemoveDialog({ org, onSaved, onClose, target }: Props & { onClose: () => void; target: OrganizationDetail["representatives"][number] }) {
  const remove = useMutation({
    mutationFn: () => put(org.id, org.representatives.filter((r) => r.id !== target.id)),
    onSuccess: (next) => onSaved(next, t("org.rep.removed", { name: target.fullName })),
  });
  return (
    <Dialog open onClose={onClose} title={t("org.rep.removeTitle", { name: target.fullName })} description={t("org.rep.removeHint", { email: target.email, org: org.name })}>
      {org.representatives.length === 1 && <p className="mb-3 font-semibold">{t("org.rep.last")}</p>}
      {remove.error && (
        <p role="alert" className="mb-3 font-semibold text-bad">
          {errorText(remove.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button look="primary" disabled={remove.isPending} onClick={() => remove.mutate()}>
          {t("org.rep.removeSubmit")}
        </Button>
        <Button onClick={onClose}>{t("reason.keep")}</Button>
      </div>
    </Dialog>
  );
}

export function Representatives({ org, onSaved }: Props) {
  const admin = useIsAdmin();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<OrganizationDetail["representatives"][number] | null>(null);
  const saved: Props["onSaved"] = (next, notice) => {
    setAdding(false);
    setRemoving(null);
    onSaved(next, notice);
  };
  return (
    <section aria-labelledby="reps" className="grid grid-cols-[minmax(0,1fr)] content-start gap-3">
      <h2 id="reps" className="text-section">
        {t("org.reps")}
      </h2>
      <p className="text-table text-muted">{t(admin ? "org.reps.hint" : "org.reps.readonly")}</p>
      {org.representatives.length === 0 ? (
        <p className="border-l-8 border-signal bg-paper p-3">{t("org.reps.none")}</p>
      ) : (
        <ul className="border-t-2 border-ink bg-paper">
          {org.representatives.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
              <span className="min-w-0">
                <b className="block break-words">{r.fullName}</b>
                <span className="break-all">{r.email}</span>
              </span>
              {admin && (
                <Button aria-label={t("org.rep.removeOf", { name: r.fullName })} onClick={() => setRemoving(r)}>
                  {t("org.rep.remove")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {admin &&
        (adding ? (
          <AddForm org={org} onSaved={saved} onCancel={() => setAdding(false)} />
        ) : (
          <Button className="justify-self-start" disabled={org.representatives.length >= 20} onClick={() => setAdding(true)}>
            {t("org.rep.add")}
          </Button>
        ))}
      {removing && <RemoveDialog org={org} target={removing} onSaved={saved} onClose={() => setRemoving(null)} />}
    </section>
  );
}
