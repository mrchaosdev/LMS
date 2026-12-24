import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { formatTime, t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import type { Result } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Field } from "@/shared/ui/Field";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { classKey, learnersKey } from "./queries";

type Paper = { attemptId: string; examTitle: string; submittedAt: string };
type Essay = { questionId: string; position: number; prompt: { text?: string }; maxPoints: number; answer: string | null };

function Sheet({ attemptId, onDone }: { attemptId: string; onDone: (result: Result) => void }) {
  const [points, setPoints] = useState<Record<string, string>>({});
  const essays = useQuery({
    queryKey: ["essays", attemptId],
    queryFn: ({ signal }) => api<Essay[]>(`/attempts/${attemptId}/grading`, { signal }),
  });
  const valid = (q: Essay) => {
    const raw = points[q.questionId] ?? "";
    const n = Number(raw);
    return raw !== "" && Number.isInteger(n) && n >= 0 && n <= q.maxPoints;
  };
  const grade = useMutation({
    mutationFn: () =>
      api<Result>(`/attempts/${attemptId}/grading`, {
        method: "POST",
        body: { grades: (essays.data ?? []).map((q) => ({ questionId: q.questionId, points: Number(points[q.questionId]) })) },
      }),
    onSuccess: onDone,
  });
  const taken = (e: unknown) => e instanceof ApiError && e.status === 409;
  if (!essays.data) {
    if (taken(essays.error)) return <p role="alert">{t("cls.grade.conflict")}</p>;
    return essays.error ? <ErrorState error={essays.error} onRetry={() => void essays.refetch()} /> : <Loading rows={4} />;
  }
  const left = essays.data.filter((q) => !valid(q)).length;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (left === 0 && !grade.isPending) grade.mutate();
  };
  return (
    <form className="grid gap-6 bg-paper p-4" onSubmit={submit}>
      {[...essays.data]
        .sort((a, b) => a.position - b.position)
        .map((q) => (
          <section key={q.questionId} className="grid gap-2">
            <p className="text-table text-muted">{t("cls.grade.question", { n: q.position, max: q.maxPoints })}</p>
            <h3 className="max-w-[70ch] text-lesson break-words">{q.prompt.text}</h3>
            <p className="max-w-[70ch] border-l-4 border-mid pl-3 break-words whitespace-pre-wrap">
              {q.answer ?? <span className="text-muted">{t("cls.grade.blank")}</span>}
            </p>
            <div className="max-w-60">
              <Field
                label={t("cls.grade.points", { n: q.position, max: q.maxPoints })}
                inputMode="numeric"
                autoComplete="off"
                error={points[q.questionId] && !valid(q) ? t("cls.grade.bad", { max: q.maxPoints }) : undefined}
                value={points[q.questionId] ?? ""}
                onChange={(e) => setPoints({ ...points, [q.questionId]: e.target.value.trim() })}
              />
            </div>
          </section>
        ))}
      {grade.error && (
        <p role="alert" className="font-semibold text-bad">
          {taken(grade.error) ? t("cls.grade.conflict") : errorText(grade.error)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" look="primary" disabled={left > 0 || grade.isPending}>
          {t("cls.grade.submit")}
        </Button>
        <p className="text-table text-muted">{left > 0 ? t("cls.grade.left", { n: left }) : t("cls.grade.warn")}</p>
      </div>
    </form>
  );
}

export function GradingTab({ classId }: { classId: string }) {
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const [done, setDone] = useState("");
  const papers = useList<Paper>(["grading", classId], `/classes/${classId}/grading`);
  if (!papers.rows) return papers.error ? <ErrorState error={papers.error} onRetry={papers.refetch} /> : <Loading rows={4} />;
  const picked = papers.rows.find((p) => p.attemptId === params.get("bai")) ?? papers.rows[0];
  const status = (
    <p role="status" className={done ? "font-semibold text-ok" : "sr-only"}>
      {done}
    </p>
  );
  if (!picked)
    return (
      <div>
        {status}
        <EmptyState title={t("cls.grade.empty")} hint={t("cls.grade.emptyHint")} />
      </div>
    );
  return (
    <div className="grid gap-3">
      <p className="text-muted">{t("cls.grade.anon")}</p>
      {status}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <ListFrame list={papers}>
        <ul>
          {papers.rows.map((paper, i) => (
            <li key={paper.attemptId}>
              <button
                type="button"
                aria-pressed={paper.attemptId === picked.attemptId}
                onClick={() => {
                  setDone("");
                  const next = new URLSearchParams(params);
                  next.set("bai", paper.attemptId);
                  setParams(next, { replace: true, preventScrollReset: true });
                }}
                className="w-full border-b border-line bg-paper px-3 py-2 text-left aria-pressed:border-l-8 aria-pressed:border-l-ink aria-pressed:bg-selected"
              >
                <b className="block break-words">{t("cls.grade.item", { n: (papers.page - 1) * papers.pageSize + i + 1, exam: paper.examTitle })}</b>
                <span className="text-table text-muted">{t("cls.grade.sent", { time: formatTime(paper.submittedAt) })}</span>
              </button>
            </li>
          ))}
        </ul>
        <Pager list={papers} />
        </ListFrame>
        <Sheet
          key={picked.attemptId}
          attemptId={picked.attemptId}
          onDone={(result) => {
            setDone(t("cls.grade.done", { score: result.score ?? 0, max: result.maxScore ?? 0 }));
            void client.invalidateQueries({ queryKey: ["grading", classId] });
            void client.invalidateQueries({ queryKey: learnersKey(classId) });
            void client.invalidateQueries({ queryKey: classKey(classId) });
          }}
        />
      </div>
    </div>
  );
}
