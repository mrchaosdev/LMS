import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { RequestDetail, Scores } from "@/shared/lib/work";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { Field, INPUT } from "@/shared/ui/Field";
import { complete, RubricInputs } from "@/shared/ui/Rubric";
import { TextArea } from "@/shared/ui/TextArea";

/** Giá trị cho ô ngày giờ của trình duyệt, theo giờ máy. */
const local = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};

function ExamGrades({ detail, grades, onChange }: { detail: RequestDetail; grades: Record<string, string>; onChange: (g: Record<string, string>) => void }) {
  const attempt = detail.attempt;
  if (!attempt) return null;
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="pb-1 text-section font-bold">{t("decide.grades")}</legend>
      <p className="text-table text-muted">{t("decide.gradesHint", { score: attempt.score, max: attempt.maxScore, percent: attempt.passPercent })}</p>
      <ol className="border-t-2 border-ink">
        {[...attempt.questions]
          .sort((a, b) => a.position - b.position)
          .map((q) => (
            <li key={q.questionId} className="grid grid-cols-[minmax(0,1fr)] gap-2 border-b border-line py-3">
              <p className="break-words whitespace-pre-wrap">
                <b>{q.position}.</b> {q.prompt.text}
              </p>
              {q.kind === "written" ? (
                <p className="border-l-4 border-mid pl-3 break-words whitespace-pre-wrap">{q.answer.join("\n") || t("decide.blank")}</p>
              ) : (
                <ul className="grid gap-1 text-table">
                  {(q.options as { id: string; text: string }[]).map((o) => (
                    <li key={o.id} className={q.correct.includes(o.id) ? "font-semibold" : ""}>
                      {o.text}
                      {q.answer.includes(o.id) ? ` (${t("decide.chosen")})` : ""}
                      {q.correct.includes(o.id) ? ` (${t("decide.correct")})` : ""}
                    </li>
                  ))}
                </ul>
              )}
              <label className="flex flex-wrap items-center gap-2">
                {t("decide.newPoints", { n: q.position })}
                <input
                  inputMode="numeric"
                  className={`${INPUT} max-w-20`}
                  value={grades[q.questionId] ?? String(q.points)}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, "");
                    onChange({ ...grades, [q.questionId]: digits && String(Math.min(q.maxPoints, Number(digits))) });
                  }}
                />
                {t("rubric.of", { max: q.maxPoints })}
              </label>
            </li>
          ))}
      </ol>
    </fieldset>
  );
}

export function DecisionForm({ detail }: { detail: RequestDetail }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const back = (useLocation().state as { back?: string } | null)?.back ?? "";
  const [response, setResponse] = useState("");
  const [grades, setGrades] = useState<Record<string, string>>({});
  const [scores, setScores] = useState<Scores>(detail.submission?.scores ?? {});
  const [until, setUntil] = useState(() => local(new Date(Math.max(Date.now(), detail.expiresAt ? Date.parse(detail.expiresAt) : 0) + 14 * 86_400_000).toISOString()));
  const [asking, setAsking] = useState<boolean | null>(null);

  const changed = (detail.attempt?.questions ?? []).flatMap((q) => {
    const text = grades[q.questionId];
    return text !== undefined && text !== "" && Number(text) !== q.points ? [{ questionId: q.questionId, points: Number(text) }] : [];
  });
  const acceptable =
    detail.kind === "exam" ? changed.length > 0
    : detail.kind === "assignment" ? Boolean(detail.submission) && complete(detail.submission!.rubric, scores)
    : detail.kind === "extension" ? until !== "" && new Date(until).getTime() > Date.now()
    : true;
  const decide = useMutation({
    mutationFn: (accept: boolean) =>
      api<RequestDetail>(`/requests/${detail.id}/decision`, {
        method: "POST",
        body: {
          accept,
          response: response.trim(),
          ...(accept && detail.kind === "exam" ? { grades: changed } : {}),
          ...(accept && detail.kind === "assignment" ? { scores } : {}),
          ...(accept && detail.kind === "extension" ? { expiresAt: new Date(until).toISOString() } : {}),
        },
      }),
    onSuccess: async (saved, accept) => {
      client.setQueryData(["request", detail.id], saved);
      await client.invalidateQueries({ queryKey: ["requests"] });
      void navigate(`/xu-ly-yeu-cau${back}`, { state: { done: t(accept ? "decide.accepted" : "decide.rejected", { name: detail.fullName }) } });
    },
    // Người khác vừa xử lý thì lấy lại, chữ đang gõ vẫn còn.
    onError: () => void client.invalidateQueries({ queryKey: ["request", detail.id] }),
  });
  const send = (event: FormEvent) => event.preventDefault();

  return (
    <form className="grid grid-cols-[minmax(0,1fr)] gap-4 border-t-6 border-brand bg-paper p-4" onSubmit={send}>
      <h2 className="text-section font-bold">{t("decide.title")}</h2>
      <ExamGrades detail={detail} grades={grades} onChange={setGrades} />
      {detail.kind === "assignment" && detail.submission && <RubricInputs rubric={detail.submission.rubric} scores={scores} onChange={setScores} />}
      {detail.kind === "extension" && (
        <div className="max-w-80">
          <Field label={t("decide.until")} type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} />
        </div>
      )}
      {(detail.kind === "criterion" || detail.kind === "makeup" || detail.kind === "certificate_name") && <p>{t(`decide.effect.${detail.kind}`, { name: detail.wantedName ?? "" })}</p>}
      {detail.released && (detail.kind === "exam" || detail.kind === "assignment") && <p className="border-l-8 border-signal pl-3 font-semibold">{t("decide.released")}</p>}
      <TextArea label={t("decide.response")} hint={t("decide.responseHint")} maxLength={2000} value={response} onChange={(e) => setResponse(e.target.value)} />
      <ErrorLine error={decide.error} />
      <div className="flex flex-wrap gap-2">
        <Button look="primary" disabled={!acceptable || decide.isPending} onClick={() => setAsking(true)}>
          {t("decide.accept")}
        </Button>
        <Button disabled={!response.trim() || decide.isPending} onClick={() => setAsking(false)}>
          {t("decide.reject")}
        </Button>
      </div>
      {!acceptable && <p className="text-table text-muted">{t(`decide.need.${detail.kind === "exam" || detail.kind === "assignment" ? detail.kind : "extension"}`)}</p>}
      {!response.trim() && <p className="text-table text-muted">{t("decide.needReason")}</p>}
      {asking !== null && (
        <Dialog open onClose={() => setAsking(null)} title={t(asking ? "decide.askAccept" : "decide.askReject", { name: detail.fullName })} description={t("decide.final")}>
          <div className="grid gap-3">
            <ErrorLine error={decide.error} />
            <div className="flex flex-wrap gap-2">
              <Button look="primary" disabled={decide.isPending} onClick={() => decide.mutate(asking)}>
                {t(asking ? "decide.accept" : "decide.reject")}
              </Button>
              <Button onClick={() => setAsking(null)}>{t("reason.keep")}</Button>
            </div>
          </div>
        </Dialog>
      )}
    </form>
  );
}
