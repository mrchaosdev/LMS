import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import type { ClassDetail, ClassKind } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { TextArea } from "@/shared/ui/TextArea";
import { SessionFields, sessionBody, sessionProblem, type SessionDraft } from "./SessionFields";
import { VersionPicker } from "./VersionPicker";

export function NewClassPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  const [form, setForm] = useState({ versionId: "", code: "", title: "", capacity: "24", startsOn: "", endsOn: "", accessDays: "90", emails: "" });
  const [kind, setKind] = useState<ClassKind>("scheduled");
  const [sessions, setSessions] = useState<SessionDraft[]>([]);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value });
  const endEarly = form.startsOn !== "" && form.endsOn !== "" && form.endsOn < form.startsOn;
  const sessionsBad = kind === "scheduled" && sessions.some(sessionProblem);

  const create = useMutation({
    mutationFn: () =>
      api<ClassDetail>("/classes", {
        method: "POST",
        body: {
          versionId: form.versionId,
          code: form.code.trim(),
          title: form.title.trim(),
          kind,
          accessDays: kind === "self_paced" ? Number(form.accessDays) : null,
          capacity: Number(form.capacity),
          startsOn: form.startsOn,
          endsOn: form.endsOn,
          instructorEmails: form.emails.split(/[\s,;]+/).filter(Boolean),
          sessions: kind === "scheduled" ? sessions.map(sessionBody) : [],
        },
      }),
    onSuccess: (made) => {
      void client.invalidateQueries({ queryKey: ["classes"] });
      void navigate(`/lop/${made.id}?tab=ghi-danh`);
    },
  });
  const fields = create.error instanceof ApiError ? create.error.fields : {};
  const fieldError = (name: string) => (fields[name] ? `${t("cls.new.field")} ${fields[name]}` : undefined);
  const taken = create.error instanceof ApiError && create.error.status === 409;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!create.isPending && !endEarly && !sessionsBad) create.mutate();
  };

  return (
    <>
      <PageBand back={{ to: "/lop", label: t("cls.back") }} title={t("cls.new.title")} />
      <PageBody>
        <form className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6" onSubmit={submit}>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 bg-paper p-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <VersionPicker value={form.versionId} onChange={(versionId) => setForm((f) => ({ ...f, versionId }))} />
            </div>
            <div className="sm:col-span-2">
              <Field label={t("cls.new.name")} required maxLength={200} value={form.title} onChange={set("title")} error={fieldError("title")} />
            </div>
            <Field label={t("cls.new.code")} required maxLength={50} value={form.code} onChange={set("code")} error={taken ? t("cls.new.codeTaken") : fieldError("code")} />
            <Field label={t("cls.new.capacity")} type="number" required min={1} max={1000} value={form.capacity} onChange={set("capacity")} error={fieldError("capacity")} />
            <fieldset className="grid gap-1 sm:col-span-2">
              <legend className="font-semibold">{t("cls.new.kind")}</legend>
              {(["scheduled", "self_paced"] as const).map((k) => (
                <label key={k} className="flex min-h-11 items-center gap-3">
                  <input type="radio" name="kind" className="size-5 accent-brand" checked={kind === k} onChange={() => setKind(k)} />
                  {t(k === "scheduled" ? "cls.new.scheduled" : "cls.new.selfPaced")}
                </label>
              ))}
            </fieldset>
            <Field label={t(kind === "scheduled" ? "cls.new.starts" : "cls.new.enrollFrom")} type="date" required value={form.startsOn} onChange={set("startsOn")} error={fieldError("startsOn")} />
            <Field
              label={t(kind === "scheduled" ? "cls.new.ends" : "cls.new.enrollTo")}
              type="date"
              required
              min={form.startsOn}
              value={form.endsOn}
              onChange={set("endsOn")}
              error={endEarly ? t("cls.new.endBeforeStart") : fieldError("endsOn")}
            />
            {kind === "self_paced" && (
              <Field label={t("cls.new.access")} type="number" required min={1} max={1095} value={form.accessDays} onChange={set("accessDays")} error={fieldError("accessDays")} />
            )}
            <div className="sm:col-span-2">
              <TextArea label={t("cls.new.instructors")} hint={t("cls.new.instructorsHint")} rows={2} value={form.emails} onChange={set("emails")} error={fieldError("instructorEmails")} />
            </div>
          </div>
          {kind === "scheduled" && <SessionFields sessions={sessions} onChange={setSessions} firstDate={form.startsOn} />}
          {create.error && !taken && (
            <p role="alert" className="font-semibold text-bad">
              {errorText(create.error)}
              {fieldError("sessions") ? ` ${fieldError("sessions")}` : ""}
            </p>
          )}
          <Button type="submit" look="cta" className="justify-self-start" disabled={create.isPending || endEarly || sessionsBad}>
            {t("cls.new.submit")}
          </Button>
        </form>
      </PageBody>
    </>
  );
}
