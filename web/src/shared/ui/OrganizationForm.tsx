import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import type { Organization } from "@/shared/lib/types";
import { Button } from "./Button";
import { Field } from "./Field";

type Props = {
  /** Có thì sửa, không thì tạo mới. */
  current?: Organization;
  initialName?: string;
  submit: string;
  onDone: (org: Organization) => void;
  onCancel: () => void;
};

export function OrganizationForm({ current, initialName = "", submit, onDone, onCancel }: Props) {
  const client = useQueryClient();
  const [name, setName] = useState(current?.name ?? initialName);
  const [taxCode, setTaxCode] = useState(current?.taxCode ?? "");
  const [checked, setChecked] = useState(false);
  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), taxCode: taxCode.trim() || null };
      return current
        ? api<Organization>(`/organizations/${current.id}`, { method: "PUT", body: { ...body, active: current.active } })
        : api<Organization>("/organizations", { method: "POST", body });
    },
    onSuccess: (org) => {
      void client.invalidateQueries({ queryKey: ["organizations"] });
      void client.invalidateQueries({ queryKey: ["pick", "/organizations"] });
      onDone(org);
    },
  });
  const send = (event: FormEvent) => {
    event.preventDefault();
    // Hộp thoại nằm trong form khác thì không được gửi luôn form đó.
    event.stopPropagation();
    setChecked(true);
    if (name.trim() && !save.isPending) save.mutate();
  };
  const server = save.error instanceof ApiError ? save.error : null;
  const taken = server?.status === 409;
  return (
    <form className="grid gap-3" onSubmit={send} noValidate>
      <Field label={t("org.name")} maxLength={300} value={name} onChange={(e) => setName(e.target.value)} error={checked && !name.trim() ? t("org.needName") : server?.fields.name} />
      <Field
        label={t("org.tax")}
        inputMode="numeric"
        maxLength={20}
        hint={t("org.taxHint")}
        value={taxCode}
        onChange={(e) => {
          setTaxCode(e.target.value);
          save.reset();
        }}
        error={taken ? t("org.taxTaken", { code: taxCode.trim() }) : server?.fields.taxCode}
      />
      {save.error && !taken && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(save.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" look="primary" disabled={save.isPending}>
          {submit}
        </Button>
        <Button onClick={onCancel}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}
