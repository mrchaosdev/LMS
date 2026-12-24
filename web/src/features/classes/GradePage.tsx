import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useBlocker, useLocation, useNavigate, useParams } from "react-router";
import { formatTime, t } from "@/shared/i18n";
import { api, ApiError } from "@/shared/lib/api";
import type { Page } from "@/shared/lib/types";
import type { SubmissionDetail, SubmissionRow } from "@/shared/lib/work";
import { RichText } from "@/shared/lesson/RichText";
import { Button, buttonClass } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { ErrorState } from "@/shared/ui/ErrorState";
import { FileLinks } from "@/shared/ui/FileLinks";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { complete, maxOf, RubricInputs, RubricList, sumOf } from "@/shared/ui/Rubric";
import { StatusTag } from "@/shared/ui/StatusTag";
import { TextArea } from "@/shared/ui/TextArea";
import { rowState, rowTone } from "./SubmissionsTab";

/** Bài chờ chấm lâu nhất, khác bài đang mở. */
async function nextWaiting(classId: string, current: string) {
  const page = await api<Page<SubmissionRow>>(`/classes/${classId}/submissions?state=submitted&page=1&pageSize=20`);
  return page.items.find((r) => r.id !== current)?.id ?? null;
}

function Marking({ s, classId }: { s: SubmissionDetail; classId: string }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [scores, setScores] = useState(s.draft?.scores ?? s.scores ?? {});
  const [feedback, setFeedback] = useState(s.draft?.comment ?? s.feedback);
  const [dirty, setDirtyState] = useState(false);
  // Ref đổi ngay, để chuyển trang sau khi lưu không bị hỏi lại.
  const unsaved = useRef(false);
  const setDirty = (value: boolean) => {
    unsaved.current = value;
    setDirtyState(value);
  };
  const [asking, setAsking] = useState<"grade" | "return" | null>(null);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsaved.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = useMutation({
    mutationFn: () => api(`/submissions/${s.id}/mark`, { method: "PUT", body: { scores, comment: feedback } }),
    onSuccess: () => setDirty(false),
  });
  const decide = useMutation({
    mutationFn: async (outcome: "grade" | "return") => {
      const saved = await api<SubmissionDetail>(`/submissions/${s.id}/grade`, { method: "POST", body: { outcome, scores, feedback: feedback.trim() } });
      return { saved, next: await nextWaiting(classId, s.id).catch(() => null) };
    },
    onSuccess: ({ saved, next }, outcome) => {
      setDirty(false);
      setAsking(null);
      client.setQueryData(["submission", s.id], saved);
      void client.invalidateQueries({ queryKey: ["class-submissions", classId] });
      void client.invalidateQueries({ queryKey: ["learners", classId] });
      const done = t(outcome === "grade" ? "mark.graded" : "mark.returned", { name: s.fullName });
      void navigate(next ? `/lop/${classId}/bai-nop/${next}` : `/lop/${classId}?tab=bai-nop`, { state: { done } });
    },
    // Người khác vừa chấm thì lấy lại, chữ đang gõ vẫn còn.
    onError: (e) => {
      if (e instanceof ApiError && e.status === 409) void client.invalidateQueries({ queryKey: ["submission", s.id] });
    },
  });
  const touch = () => {
    setDirty(true);
    save.reset();
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (complete(s.rubric, scores)) setAsking("grade");
  };
  const passing = maxOf(s.rubric) > 0 && sumOf(s.rubric, scores) * 100 >= s.passPercent * maxOf(s.rubric);
  const open = s.state === "submitted" && s.canGrade;

  return (
    <>
      {open ? (
        <form className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t-6 border-brand bg-paper p-4" onSubmit={send}>
          <RubricInputs
            rubric={s.rubric}
            scores={scores}
            onChange={(next) => {
              setScores(next);
              touch();
            }}
          />
          {complete(s.rubric, scores) && <p className={`font-semibold ${passing ? "text-ok" : "text-bad"}`}>{t(passing ? "mark.willPass" : "mark.willFail", { percent: s.passPercent })}</p>}
          <TextArea
            label={t("mark.feedback")}
            hint={t("mark.feedbackHint")}
            rows={8}
            maxLength={10000}
            value={feedback}
            onChange={(e) => {
              setFeedback(e.target.value);
              touch();
            }}
          />
          <ErrorLine error={save.error ?? decide.error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" look="primary" disabled={!complete(s.rubric, scores) || decide.isPending}>
              {t("mark.grade")}
            </Button>
            <Button disabled={!feedback.trim() || decide.isPending} onClick={() => setAsking("return")}>
              {t("mark.return")}
            </Button>
            <Button disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
              {t("mark.save")}
            </Button>
          </div>
          <p role="status" className="text-table">
            {save.isPending ? t("save.saving") : save.isSuccess && !dirty ? t("mark.saved") : dirty ? t("saveLine.waiting") : ""}
          </p>
          {!feedback.trim() && <p className="text-table text-muted">{t("mark.returnNeeds")}</p>}
        </form>
      ) : (
        <div className="grid content-start gap-3 border-t-6 border-brand bg-paper p-4">
          {s.state === "submitted" ? (
            <p className="font-semibold">{t("mark.notYours")}</p>
          ) : (
            <>
              <p className="flex flex-wrap items-center gap-3">
                <StatusTag tone={rowTone({ state: s.state === "returned" ? "returned" : "graded", passed: s.passed })}>{t(`sub.state.${rowState({ state: s.state === "returned" ? "returned" : "graded", passed: s.passed })}`)}</StatusTag>
                {s.points !== null && <b>{t("sub.points", { n: s.points, max: s.maxPoints })}</b>}
              </p>
              {s.gradedAt && <p className="text-table text-muted">{t("mark.by", { name: s.gradedBy ?? "", time: formatTime(s.gradedAt) })}</p>}
              <RubricList rubric={s.rubric} scores={s.scores} />
              {s.feedback && <p className="border-l-8 border-signal pl-3 break-words whitespace-pre-wrap">{s.feedback}</p>}
            </>
          )}
        </div>
      )}
      {asking && (
        <Dialog open onClose={() => setAsking(null)} title={t(asking === "grade" ? "mark.askGrade" : "mark.askReturn", { name: s.fullName })} description={t(asking === "grade" ? "mark.askGradeHint" : "mark.askReturnHint", { n: sumOf(s.rubric, scores), max: maxOf(s.rubric) })}>
          <div className="grid gap-3">
            <ErrorLine error={decide.error} />
            <div className="flex flex-wrap gap-2">
              <Button look="primary" disabled={decide.isPending} onClick={() => decide.mutate(asking)}>
                {t(asking === "grade" ? "mark.grade" : "mark.return")}
              </Button>
              <Button onClick={() => setAsking(null)}>{t("reason.keep")}</Button>
            </div>
          </div>
        </Dialog>
      )}
      <Dialog open={blocker.state === "blocked"} onClose={() => blocker.reset?.()} title={t("leave.title")} description={t("leave.form")}>
        <div className="flex flex-wrap gap-2">
          <Button look="primary" onClick={() => blocker.reset?.()}>
            {t("leave.stay")}
          </Button>
          <Button onClick={() => blocker.proceed?.()}>{t("leave.go")}</Button>
        </div>
      </Dialog>
    </>
  );
}

export function GradePage() {
  const { id = "", submissionId = "" } = useParams();
  const done = (useLocation().state as { done?: string } | null)?.done;
  const query = useQuery({ queryKey: ["submission", submissionId], queryFn: ({ signal }) => api<SubmissionDetail>(`/submissions/${submissionId}`, { signal }), refetchOnWindowFocus: false });
  const s = query.data;
  return (
    <>
      <PageBand
        back={{ to: `/lop/${id}?tab=bai-nop`, label: t("mark.back") }}
        lead={s?.assignmentTitle}
        title={s?.fullName ?? t("mark.title")}
        meta={
          s?.submittedAt && (
            <p>
              {t("sub.attempt", { n: s.number })}. {t("sub.sentAt", { time: formatTime(s.submittedAt) })}
              {s.late ? `. ${t("sub.lateTag")}` : ""}
            </p>
          )
        }
        aside={
          <Link to={`/lop/${id}?tab=bai-nop&state=submitted`} className={buttonClass("quiet", "justify-self-start lg:justify-self-end")}>
            {t("mark.queue")}
          </Link>
        }
      />
      <PageBody>
        {done && (
          <p role="status" className="border-l-8 border-ok bg-paper p-3 font-semibold break-words">
            {done}
          </p>
        )}
        {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
        {!s ? (
          !query.error && <Loading rows={6} />
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
              <details className="bg-paper p-4">
                <summary className="min-h-11 cursor-pointer py-2 font-bold">{t("sub.task")}</summary>
                <RichText doc={s.instructions} />
              </details>
              <section className="grid gap-3 bg-paper p-4">
                <h2 className="text-section font-bold">{t("peer.work")}</h2>
                {s.body && <p className="max-w-[70ch] break-words whitespace-pre-wrap">{s.body}</p>}
                {s.files.length > 0 && <FileLinks files={s.files} />}
              </section>
              {s.peerComments.length > 0 && (
                <section className="grid gap-2 bg-paper p-4">
                  <h2 className="text-section font-bold">{t("sub.peers")}</h2>
                  <ul>
                    {s.peerComments.map((p, i) => (
                      <li key={i} className="grid gap-1 border-t border-line py-2">
                        <b className="tabular-nums">{t("rubric.total", { n: sumOf(s.rubric, p.scores), max: maxOf(s.rubric) })}</b>
                        <span className="break-words whitespace-pre-wrap">{p.comment}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {s.previous.length > 0 && (
                <section className="grid gap-2 bg-paper p-4">
                  <h2 className="text-section font-bold">{t("mark.previous")}</h2>
                  <ul>
                    {s.previous.map((p) => (
                      <li key={p.id} className="border-t border-line py-2">
                        <Link to={`/lop/${id}/bai-nop/${p.id}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
                          {t("sub.attempt", { n: p.number })}
                        </Link>
                        {p.feedback && <p className="break-words whitespace-pre-wrap">{p.feedback}</p>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
            <Marking key={`${s.id}-${s.state}`} s={s} classId={id} />
          </div>
        )}
      </PageBody>
    </>
  );
}
