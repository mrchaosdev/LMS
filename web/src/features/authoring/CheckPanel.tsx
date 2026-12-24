import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { formatTime, t, type Key } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { Button, buttonClass } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ExportButton } from "@/shared/ui/ExportButton";
import { Loading } from "@/shared/ui/Loading";
import { TextArea } from "@/shared/ui/TextArea";
import { Comments } from "./Comments";
import { CommentForm, ReviewPanel } from "./ReviewPanel";
import { anyUnsaved, flushAll, lessonKey } from "./store";
import { versionKey, type LessonDraft, type Problem, type Version } from "./types";

function SubmitDialog({ version, onClose }: { version: Version; onClose: () => void }) {
  const client = useQueryClient();
  const [changes, setChanges] = useState(version.changes);
  const submit = useMutation({
    mutationFn: () => api<Version>(`/course-versions/${version.id}/submission`, { method: "POST", body: { changes: changes.trim() } }),
    onSuccess: (saved) => {
      client.setQueryData(versionKey(version.id), saved);
      onClose();
    },
    onError: () => void client.invalidateQueries({ queryKey: ["check", version.id] }),
  });
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (changes.trim() && !submit.isPending) submit.mutate();
  };
  return (
    <Dialog open onClose={onClose} title={t("submit.title", { n: version.number })} description={t("submit.effect")}>
      <form className="grid gap-3" onSubmit={send}>
        <TextArea label={t("submit.changes")} hint={t("submit.changesHint")} maxLength={2000} value={changes} onChange={(e) => setChanges(e.target.value)} />
        {submit.error && (
          <p role="alert" className="font-semibold text-bad">
            {errorText(submit.error)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" look="primary" disabled={!changes.trim() || submit.isPending}>
            {t("submit.send")}
          </Button>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Chỗ còn thiếu trước khi gửi duyệt. Bấm vào là tới đúng bài và khối. */
type Props = { version: Version; onJump: (lessonId: string, blockId: string | null) => void; onTab: (tab: "bai-thi" | "bai-nop" | "dieu-kien", itemId?: string) => void };

/** Mã thiếu sửa được ở thẻ nào. */
const tabFor = (code: string) =>
  ["no_criteria", "criterion_exam_missing", "exam_not_used", "criterion_assignment_missing", "assignment_not_used"].includes(code) ? "dieu-kien"
  : code.startsWith("exam_") ? "bai-thi"
  : code.startsWith("assignment_") ? "bai-nop"
  : null;

export function CheckPanel({ version, onJump, onTab }: Props) {
  const [sending, setSending] = useState(false);
  const check = useQuery({
    queryKey: ["check", version.id],
    // Gửi hết thay đổi rồi mới kiểm, để danh sách đúng với chữ đang thấy.
    queryFn: async ({ signal }) => {
      await flushAll();
      return api<{ problems: Problem[] }>(`/course-versions/${version.id}/check`, { signal });
    },
    enabled: version.can.edit,
    gcTime: 0,
  });
  const lessons = new Map(version.chapters.flatMap((c) => c.lessons).map((l) => [l.id, l.title]));
  const problems = check.data?.problems;
  const unsaved = anyUnsaved();
  // Tải các bài có khối còn thiếu để nói đúng là khối nào.
  const ids = [...new Set((problems ?? []).flatMap((p) => (p.lessonId && p.blockId ? [p.lessonId] : [])))];
  const drafts = useQueries({ queries: ids.map((id) => ({ queryKey: lessonKey(id), queryFn: () => api<LessonDraft>(`/lessons/${id}`) })) });
  const where = (p: Problem) => {
    const blocks = drafts[ids.indexOf(p.lessonId ?? "")]?.data?.blocks ?? [];
    const at = blocks.findIndex((b) => b.id === p.blockId);
    const block = blocks[at];
    return block ? t("check.block", { n: at + 1, type: t(`block.${block.type}`) }) : "";
  };
  return (
    <div className="mx-auto grid w-full max-w-[70ch] grid-cols-[minmax(0,1fr)] gap-6">
      {version.can.edit && (
        <section aria-busy={check.isFetching} className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {!problems ? (
            check.error ? <ErrorState error={check.error} onRetry={() => void check.refetch()} /> : <Loading />
          ) : (
            <>
              <div role="status">
                <h2 className="text-section font-bold">{problems.length === 0 ? t("check.ready") : t("check.missing", { n: problems.length })}</h2>
              </div>
              {problems.length > 0 && (
                <ul className="border-t-2 border-ink">
                  {problems.map((p, i) => {
                    const what = t(`problem.${p.code}` as Key);
                    const title = p.lessonId ? lessons.get(p.lessonId) : undefined;
                    return (
                      <li key={`${p.code}-${p.lessonId}-${p.blockId}-${p.examId}-${p.assignmentId}-${i}`} className="border-b border-line">
                        {p.lessonId ? (
                          <button type="button" className="block min-h-11 w-full bg-paper px-3 py-2 text-left hover:bg-selected" onClick={() => onJump(p.lessonId!, p.blockId)}>
                            <b className="block break-words underline underline-offset-4">{title ?? t("lesson.untitled")}</b>
                            <span>
                              {where(p)}
                              {what}
                            </span>
                          </button>
                        ) : (
                          <div className="bg-paper px-3 py-2">
                            <p>
                              {p.examId && <b>{version.exams.find((e) => e.id === p.examId)?.title}: </b>}
                              {p.assignmentId && <b>{version.assignments.find((a) => a.id === p.assignmentId)?.title}: </b>}
                              {what}
                            </p>
                            {tabFor(p.code) && (
                              <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => onTab(tabFor(p.code)!, p.examId ?? p.assignmentId ?? undefined)}>
                                {t(tabFor(p.code) === "bai-thi" ? "check.goExam" : tabFor(p.code) === "bai-nop" ? "check.goAssignment" : "check.goCriteria")}
                              </button>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              {unsaved && (
                <p role="alert" className="border-l-8 border-signal bg-paper p-3 font-semibold">
                  {t("check.unsaved")}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {version.can.submit && (
                  <button type="button" className={buttonClass("cta")} disabled={problems.length > 0 || unsaved || check.isFetching} onClick={() => setSending(true)}>
                    {t("submit.open")}
                  </button>
                )}
                <Button disabled={check.isFetching} onClick={() => void check.refetch()}>
                  {t("check.again")}
                </Button>
              </div>
            </>
          )}
        </section>
      )}
      {version.can.review && <ReviewPanel version={version} />}
      {!version.can.edit && !version.can.review && (
        <section className="grid gap-1">
          <h2 className="text-section font-bold">{t(`version.status.${version.status}`)}</h2>
          {version.submittedBy && version.submittedAt && <p>{t("submit.by", { name: version.submittedBy, time: formatTime(version.submittedAt) })}</p>}
          {version.changes && <p className="break-words whitespace-pre-line">{version.changes}</p>}
        </section>
      )}
      {!version.can.review && version.chapters.some((c) => c.lessons.some((l) => !l.scorm)) && (
        <div className="grid gap-1">
          <ExportButton path={`/course-versions/${version.id}/scorm.zip`} fileName="ban.zip" label={t("scorm.downloadVersion")} />
          <p className="text-table text-muted">{t("scorm.downloadHint")}</p>
        </div>
      )}
      <Comments versionId={version.id} onOpen={(id) => onJump(id, null)} />
      {version.can.review && <CommentForm versionId={version.id} />}
      {sending && <SubmitDialog version={version} onClose={() => setSending(false)} />}
    </div>
  );
}
