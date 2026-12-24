import { formatTime, t } from "@/shared/i18n";
import type { RubricItem, Submission } from "@/shared/lib/work";
import { FileLinks } from "@/shared/ui/FileLinks";
import { RequestButton } from "@/shared/ui/RequestButton";
import { RubricList } from "@/shared/ui/Rubric";
import { StatusTag } from "@/shared/ui/StatusTag";

export const toneOf = (s: Submission) => (s.state === "returned" ? "bad" : s.state === "submitted" ? "wait" : s.passed ? "ok" : "bad");
export const stateOf = (s: Submission) => (s.state === "graded" ? (s.passed ? "passed" : "failed") : s.state === "draft" ? "draft" : s.state);

/** Một lần nộp đã gửi: điểm, lời phê trước, bài của mình sau. */
export function SubmissionView({ item, rubric, enrollmentId, title, open }: { item: Submission; rubric: RubricItem[]; enrollmentId: string; title: string; open: boolean }) {
  return (
    <details open={open} className="bg-paper">
      <summary className="flex min-h-14 cursor-pointer flex-wrap items-center gap-3 px-4 py-2">
        <b>{t("sub.attempt", { n: item.number })}</b>
        <StatusTag tone={toneOf(item)}>{t(`sub.state.${stateOf(item)}`)}</StatusTag>
        {item.points !== null && <span className="font-bold tabular-nums">{t("sub.points", { n: item.points, max: item.maxPoints })}</span>}
        {item.submittedAt && <span className="text-table text-muted">{t("sub.sentAt", { time: formatTime(item.submittedAt) })}</span>}
        {item.late && <span className="text-table font-semibold text-wait">{t("sub.lateTag")}</span>}
      </summary>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 border-t border-line p-4">
        {item.feedback && (
          <section className="border-l-8 border-signal pl-3">
            <h3 className="font-bold">{t("sub.feedback")}</h3>
            <p className="max-w-[70ch] break-words whitespace-pre-wrap">{item.feedback}</p>
          </section>
        )}
        {item.scores && <RubricList rubric={rubric} scores={item.scores} />}
        {item.peerComments.length > 0 && (
          <section className="grid gap-2">
            <h3 className="font-bold">{t("sub.peers")}</h3>
            <ul className="border-t border-line">
              {item.peerComments.map((p, i) => (
                <li key={i} className="border-b border-line py-2">
                  <p className="break-words whitespace-pre-wrap">{p.comment}</p>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section className="grid gap-2">
          <h3 className="font-bold">{t("sub.yours")}</h3>
          {item.body && <p className="max-w-[70ch] break-words whitespace-pre-wrap">{item.body}</p>}
          {item.files.length > 0 && <FileLinks files={item.files} />}
        </section>
        {item.canAppeal && (
          <div className="justify-self-start">
            <RequestButton enrollmentId={enrollmentId} kind="assignment" targetId={item.id} label={t("ask.kind.assignment")} subject={`${title}, ${t("sub.attempt", { n: item.number })}`} />
          </div>
        )}
      </div>
    </details>
  );
}
