import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { useMe } from "@/shared/lib/session";
import type { AdminUser, Role } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";
import { TextArea } from "@/shared/ui/TextArea";
import { ReasonForm } from "@/shared/ui/ReasonForm";
import { RolePicker } from "./RolePicker";
import { roleName, toGrants } from "./roles";

type Props = { user: AdminUser; onClose: () => void; onDone: (message: string) => void };

function RolesForm({ user, onClose, onDone }: Props) {
  const client = useQueryClient();
  const self = useMe().data?.id === user.id;
  const before = new Set(user.roles.map((r) => r.role));
  const [chosen, setChosen] = useState<Set<Role>>(() => new Set(before));
  const [review, setReview] = useState(false);
  const added = [...chosen].filter((r) => !before.has(r));
  const removed = [...before].filter((r) => !chosen.has(r));
  const save = useMutation({
    mutationFn: () => api<AdminUser>(`/admin/users/${user.id}/roles`, { method: "PUT", body: { roles: toGrants(user.roles, chosen) } }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin"] });
      onDone(t("admin.roles.done", { name: user.fullName }));
    },
  });
  return (
    <div className="grid gap-4">
      {save.error && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(save.error)}
        </p>
      )}
      {review ? (
        <div role="status" className="grid gap-2">
          {added.length > 0 && <p>{t("admin.roles.add", { list: added.map(roleName).join(", ") })}</p>}
          {removed.length > 0 && <p className="font-semibold">{t("admin.roles.remove", { list: removed.map(roleName).join(", ") })}</p>}
          <p>{t("admin.roles.effect", { name: user.fullName })}</p>
        </div>
      ) : (
        <RolePicker chosen={chosen} onChange={setChosen} locked={self && before.has("admin") ? "admin" : undefined} />
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <Button onClick={review ? () => setReview(false) : onClose}>{review ? t("common.back") : t("common.cancel")}</Button>
        {review ? (
          <Button look="primary" disabled={save.isPending} onClick={() => save.mutate()}>
            {t("admin.roles.confirm")}
          </Button>
        ) : (
          <Button look="primary" disabled={added.length + removed.length === 0} onClick={() => setReview(true)}>
            {t("admin.roles.next")}
          </Button>
        )}
      </div>
    </div>
  );
}

function MfaForm({ user, onClose, onDone }: Props) {
  const client = useQueryClient();
  const reset = useMutation({
    mutationFn: () => api(`/admin/users/${user.id}/mfa-reset`, { method: "POST" }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["admin"] });
      onDone(t("admin.mfa.done", { name: user.fullName }));
    },
  });
  return (
    <div className="grid gap-4">
      {reset.error && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(reset.error)}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <Button onClick={onClose}>{t("common.cancel")}</Button>
        <Button look="primary" disabled={reset.isPending} onClick={() => reset.mutate()}>
          {t("admin.mfa.reset")}
        </Button>
      </div>
    </div>
  );
}

function ProfileForm({ user, onClose, onDone }: Props) {
  const client = useQueryClient();
  const [fullName, setFullName] = useState(user.fullName);
  const [email, setEmail] = useState(user.email);
  const [reason, setReason] = useState("");
  const moved = email.trim().toLowerCase() !== user.email.toLowerCase();
  const save = useMutation({
    mutationFn: () => api<AdminUser>(`/admin/users/${user.id}/profile`, { method: "PUT", body: { fullName: fullName.trim(), email: email.trim().toLowerCase(), reason: reason.trim() } }),
    onSuccess: (next) => {
      void client.invalidateQueries({ queryKey: ["admin"] });
      onDone(t("admin.profile.done", { name: next.fullName }));
    },
  });
  const server = save.error instanceof ApiError ? save.error : null;
  const taken = server?.status === 409;
  const changed = moved || fullName.trim() !== user.fullName;
  const blocked = !changed || !fullName.trim() || !email.includes("@") || reason.trim().length < 10;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!blocked && !save.isPending) save.mutate();
  };
  return (
    <form className="grid gap-3" onSubmit={submit} noValidate>
      <Field label={t("admin.col.name")} maxLength={200} value={fullName} onChange={(e) => setFullName(e.target.value)} error={server?.fields.fullName} />
      <Field label={t("admin.col.email")} type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} error={taken ? t("admin.profile.taken") : server?.fields.email} />
      {moved && <p className="border-l-8 border-signal pl-3 font-semibold">{t("admin.profile.signOut")}</p>}
      <p className="text-table text-muted">{t("admin.profile.certs")}</p>
      <TextArea label={t("reason.label")} hint={t("reason.hint")} rows={2} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
      {save.error && !taken && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(save.error)}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <Button onClick={onClose}>{t("common.cancel")}</Button>
        <Button type="submit" look="primary" disabled={blocked || save.isPending}>
          {t("admin.profile.save")}
        </Button>
      </div>
    </form>
  );
}

export function UserActions({ user, onDone }: { user: AdminUser; onDone: (message: string) => void }) {
  const client = useQueryClient();
  const self = useMe().data?.id === user.id;
  const lock = user.disabled ? "unlock" : "lock";
  const [open, setOpen] = useState<"roles" | "mfa" | "profile" | null>(null);
  const close = () => setOpen(null);
  const done = (message: string) => {
    close();
    onDone(message);
  };
  return (
    <div className="grid justify-items-start gap-2 py-2">
      <Button onClick={() => setOpen("profile")}>{t("admin.profile.edit")}</Button>
      <Button onClick={() => setOpen("roles")}>
        {t("admin.roles.change")}
      </Button>
      {user.mfaEnabled ? <Button onClick={() => setOpen("mfa")}>{t("admin.mfa.reset")}</Button> : <p className="text-table text-muted">{t("admin.mfa.none")}</p>}
      {self && !user.disabled ? (
        <p className="text-table text-muted">{t("admin.lock.self")}</p>
      ) : (
        <ReasonForm
          key={lock}
          start={t(`admin.${lock}`)}
          label={t("admin.lock.reason")}
          hint={t(user.disabled ? "admin.unlock.hint" : "admin.lock.hint")}
          submit={t(`admin.${lock}.submit`, { name: user.fullName })}
          run={(reason) => api<AdminUser>(`/admin/users/${user.id}/status`, { method: "PUT", body: { disabled: !user.disabled, reason } })}
          onDone={() => {
            void client.invalidateQueries({ queryKey: ["admin"] });
            onDone(t(`admin.${lock}.done`, { name: user.fullName }));
          }}
        />
      )}
      <Dialog open={open === "profile"} onClose={close} title={t("admin.profile.edit")} description={`${user.fullName}, ${user.email}`}>
        <ProfileForm user={user} onClose={close} onDone={done} />
      </Dialog>
      <Dialog open={open === "roles"} onClose={close} title={t("admin.roles.change")} description={`${user.fullName}, ${user.email}`}>
        <RolesForm user={user} onClose={close} onDone={done} />
      </Dialog>
      <Dialog open={open === "mfa"} onClose={close} title={t("admin.mfa.reset")} description={t("admin.mfa.effect", { name: user.fullName })}>
        <MfaForm user={user} onClose={close} onDone={done} />
      </Dialog>
    </div>
  );
}
