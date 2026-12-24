import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { useMe } from "@/shared/lib/session";
import type { AdminUser, Role } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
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

export function UserActions({ user, onDone }: { user: AdminUser; onDone: (message: string) => void }) {
  const client = useQueryClient();
  const self = useMe().data?.id === user.id;
  const lock = user.disabled ? "unlock" : "lock";
  const [open, setOpen] = useState<"roles" | "mfa" | null>(null);
  const close = () => setOpen(null);
  const done = (message: string) => {
    close();
    onDone(message);
  };
  return (
    <div className="grid justify-items-start gap-2 py-2">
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
      <Dialog open={open === "roles"} onClose={close} title={t("admin.roles.change")} description={`${user.fullName}, ${user.email}`}>
        <RolesForm user={user} onClose={close} onDone={done} />
      </Dialog>
      <Dialog open={open === "mfa"} onClose={close} title={t("admin.mfa.reset")} description={t("admin.mfa.effect", { name: user.fullName })}>
        <MfaForm user={user} onClose={close} onDone={done} />
      </Dialog>
    </div>
  );
}
