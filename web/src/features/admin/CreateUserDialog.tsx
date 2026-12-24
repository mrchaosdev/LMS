import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import type { AdminUser, Role } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";
import { RolePicker } from "./RolePicker";
import { toGrants } from "./roles";

function Form({ onClose, onDone }: { onClose: () => void; onDone: (user: AdminUser) => void }) {
  const client = useQueryClient();
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [roles, setRoles] = useState<Set<Role>>(() => new Set(["learner"]));
  const create = useMutation({
    mutationFn: () => api<AdminUser>("/admin/users", { method: "POST", body: { email: email.trim(), fullName: fullName.trim(), roles: toGrants([], roles) } }),
    onSuccess: (user) => {
      void client.invalidateQueries({ queryKey: ["admin"] });
      onDone(user);
    },
  });
  const fields = create.error instanceof ApiError ? create.error.fields : {};
  const taken = create.error instanceof ApiError && create.error.status === 409;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!create.isPending) create.mutate();
  };
  return (
    <form className="grid gap-4" onSubmit={submit}>
      {create.error && !taken && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(create.error)}
        </p>
      )}
      <Field
        label={t("auth.email")}
        type="email"
        required
        maxLength={254}
        autoComplete="off"
        error={taken ? t("admin.form.taken") : fields.email && t("admin.form.field")}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Field
        label={t("admin.form.name")}
        required
        maxLength={200}
        autoComplete="off"
        error={fields.fullName && t("admin.form.field")}
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
      />
      <RolePicker chosen={roles} onChange={setRoles} />
      <p className="text-table text-muted">{t("admin.form.note")}</p>
      <div className="flex flex-wrap justify-end gap-3">
        <Button onClick={onClose}>{t("common.cancel")}</Button>
        <Button type="submit" look="primary" disabled={create.isPending || !fullName.trim()}>
          {t("admin.form.submit")}
        </Button>
      </div>
    </form>
  );
}

export function CreateUserDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (user: AdminUser) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={t("admin.users.create")}>
      <Form onClose={onClose} onDone={onDone} />
    </Dialog>
  );
}
