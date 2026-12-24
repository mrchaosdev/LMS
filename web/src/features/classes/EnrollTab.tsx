import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import type { ClassDetail } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { TextArea } from "@/shared/ui/TextArea";
import { parseList } from "@/shared/lib/parseList";
import { classKey, learnersKey } from "./queries";

export function EnrollTab({ detail }: { detail: ClassDetail }) {
  const client = useQueryClient();
  const [text, setText] = useState("");
  const lines = parseList(text);
  const broken = lines.filter((l) => l.problem).length;
  const left = detail.capacity - detail.counts.enrolled - detail.counts.reserved;
  const enroll = useMutation({
    mutationFn: () =>
      api<{ added: number; already: number }>(`/classes/${detail.id}/enrollments`, {
        method: "POST",
        body: { learners: lines.map(({ email, fullName }) => ({ email, fullName })) },
      }),
    onSuccess: () => {
      setText("");
      void client.invalidateQueries({ queryKey: classKey(detail.id) });
      void client.invalidateQueries({ queryKey: learnersKey(detail.id) });
      void client.invalidateQueries({ queryKey: ["classes"] });
    },
  });
  const fields = enroll.error instanceof ApiError ? Object.entries(enroll.error.fields) : [];
  const blocked = lines.length === 0 || lines.length > 200 || broken > 0;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!blocked && !enroll.isPending) enroll.mutate();
  };

  return (
    <form className="grid gap-4" onSubmit={submit}>
      {enroll.data && (
        <div role="status" className="flex flex-wrap items-center gap-x-4 border-l-8 border-ok bg-paper p-4">
          <p className="font-semibold">{t("cls.enroll.done", enroll.data)}</p>
          <Link to={`/lop/${detail.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
            {t("cls.enroll.see")}
          </Link>
        </div>
      )}
      <div className="max-w-3xl">
        <TextArea
          label={t("cls.enroll.paste")}
          hint={t("cls.enroll.hint")}
          rows={8}
          spellCheck={false}
          placeholder={t("cls.enroll.example")}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            enroll.reset();
          }}
        />
      </div>
      {lines.length > 0 && (
        <section aria-labelledby="preview" className="max-w-3xl">
          <h2 id="preview" className="pb-2 text-section">
            {t("cls.enroll.preview", { n: lines.length })}
          </h2>
          <ul className="max-h-96 overflow-y-auto bg-paper">
            {lines.map((l) => (
              <li
                key={l.line}
                className={`grid gap-x-3 border-b border-line px-3 py-2 sm:grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)_minmax(0,160px)] ${l.problem ? "border-l-8 border-l-bad" : ""}`}
              >
                <span className="text-muted">
                  {t("cls.enroll.line")} {l.line}
                </span>
                <span className="break-all">{l.email}</span>
                <span className="break-words">{l.fullName}</span>
                <span className={l.problem ? "font-semibold text-bad" : "text-ok"}>
                  {l.problem ? t(`cls.enroll.${l.problem.key}`, "line" in l.problem ? { line: l.problem.line } : {}) : t("cls.enroll.ok")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div role="status" className="grid gap-1 font-semibold">
        {broken > 0 && <p className="text-bad">{t("cls.enroll.fix", { n: broken })}</p>}
        {lines.length > 200 && <p className="text-bad">{t("cls.enroll.tooMany")}</p>}
        {broken === 0 && lines.length > left && <p className="text-wait">{t("cls.enroll.over", { left, n: lines.length })}</p>}
      </div>
      {enroll.error && (
        <p role="alert" className="font-semibold text-bad">
          {fields.length ? t("cls.enroll.server", { fields: fields.map(([k, v]) => `${k} ${v}`).join("; ") }) : errorText(enroll.error)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" look="primary" disabled={blocked || enroll.isPending}>
          {t("cls.enroll.submit", { n: lines.length - broken })}
        </Button>
        <p className="text-table text-muted">{t("cls.enroll.mail")}</p>
      </div>
    </form>
  );
}
