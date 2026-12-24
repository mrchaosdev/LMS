import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { TextArea } from "@/shared/ui/TextArea";

const SCALES = [
  ["content", 1, 5],
  ["instructor", 1, 5],
  ["organisation", 1, 5],
  ["usefulness", 1, 5],
  ["recommend", 0, 10],
] as const;

/** Khảo sát sau khóa. Ẩn danh, trả lời một lần; chỉ hiện khi máy chủ mở. */
export function Survey({ enrollmentId }: { enrollmentId: string }) {
  const client = useQueryClient();
  const path = `/enrollments/${enrollmentId}/survey`;
  const state = useQuery({ queryKey: ["survey", enrollmentId], queryFn: ({ signal }) => api<{ open: boolean; answered: boolean }>(path, { signal }) });
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const [shown, setShown] = useState(false);
  const send = useMutation({
    mutationFn: () => api(path, { method: "POST", body: { ...picked, comment: comment.trim() } }),
    onSuccess: () => client.setQueryData(["survey", enrollmentId], { open: true, answered: true }),
  });
  if (!state.data?.open) return null;
  if (state.data.answered) return send.isSuccess ? <p role="status" className="border-l-8 border-ok bg-paper p-3 font-semibold">{t("survey.thanks")}</p> : null;
  const complete = SCALES.every(([k]) => picked[k] !== undefined);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (complete && !send.isPending) send.mutate();
  };
  return (
    <section aria-labelledby="survey" className="border-l-12 border-brand bg-paper p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="survey" className="text-section">
            {t("survey.title")}
          </h2>
          <p className="text-table text-muted">{t("survey.anonymous")}</p>
        </div>
        <Button aria-expanded={shown} onClick={() => setShown(!shown)}>
          {t(shown ? "survey.later" : "survey.start")}
        </Button>
      </div>
      {shown && (
        <form className="grid max-w-[70ch] gap-4 pt-3" onSubmit={submit}>
          {SCALES.map(([key, min, max]) => (
            <fieldset key={key} className="min-w-0">
              <legend className="pb-1 font-semibold">{t(`survey.q.${key}`)}</legend>
              <div className="flex flex-wrap gap-1">
                {Array.from({ length: max - min + 1 }, (_, i) => i + min).map((n) => (
                  <label key={n} className="grid min-h-11 min-w-11 cursor-pointer place-items-center rounded-field border border-control px-2 tabular-nums has-checked:border-ink has-checked:bg-ink has-checked:font-bold has-checked:text-paper has-focus-visible:ring-3 has-focus-visible:ring-ink">
                    <input type="radio" name={key} className="sr-only" checked={picked[key] === n} onChange={() => setPicked({ ...picked, [key]: n })} />
                    {n}
                  </label>
                ))}
              </div>
              <p className="pt-1 text-table text-muted">{t(max === 10 ? "survey.ends10" : "survey.ends5")}</p>
            </fieldset>
          ))}
          <TextArea label={t("survey.comment")} rows={3} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} />
          {send.error && (
            <p role="alert" className="font-semibold text-bad">
              {errorText(send.error)}
            </p>
          )}
          {!complete && <p className="text-table text-muted">{t("survey.needAll")}</p>}
          <Button type="submit" look="primary" className="justify-self-start" disabled={!complete || send.isPending}>
            {t("survey.send")}
          </Button>
        </form>
      )}
    </section>
  );
}
