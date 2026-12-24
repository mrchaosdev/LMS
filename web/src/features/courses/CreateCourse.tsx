import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { useIsAdmin } from "@/shared/lib/session";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { Field } from "@/shared/ui/Field";

export function CreateCourse() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button look="cta" onClick={() => setOpen(true)}>
        {t("crs.create")}
      </Button>
      {open && <Form onClose={() => setOpen(false)} />}
    </>
  );
}

function Form({ onClose }: { onClose: () => void }) {
  const admin = useIsAdmin();
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [code, setCode] = useState("");
  const [owner, setOwner] = useState("");
  const create = useMutation({
    mutationFn: () =>
      api<{ id: string; openVersionId: string | null }>("/courses", { method: "POST", body: { code, title: title.trim(), ...(owner.trim() ? { ownerEmail: owner.trim() } : {}) } }),
    onSuccess: (course) => void navigate(course.openVersionId ? `/khoa/${course.id}/ban/${course.openVersionId}` : `/khoa/${course.id}`),
  });
  const fields = create.error instanceof ApiError ? create.error.fields : {};
  const ready = title.trim().length >= 3 && /^[A-Z0-9][A-Z0-9-]+$/.test(code);
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (ready && !create.isPending) create.mutate();
  };
  return (
    <Dialog open onClose={onClose} title={t("crs.create")} description={t("crs.createHint")}>
      <form className="grid gap-3" onSubmit={send}>
        <Field label={t("crs.f.title")} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} error={fields.title} />
        <Field
          label={t("crs.f.code")}
          hint={t("crs.f.codeHint")}
          maxLength={40}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[\s_]+/g, "-").replace(/[^A-Z0-9-]/g, ""))}
          error={fields.code}
        />
        {admin && <Field label={t("crs.f.owner")} hint={t("crs.f.ownerHint")} type="email" maxLength={254} value={owner} onChange={(e) => setOwner(e.target.value)} error={fields.ownerEmail} />}
        {create.error && (
          <p role="alert" className="font-semibold text-bad">
            {errorText(create.error)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" look="primary" disabled={!ready || create.isPending}>
            {t("crs.createSubmit")}
          </Button>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Dialog>
  );
}
