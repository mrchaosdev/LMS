import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams } from "react-router";
import { formatTime, t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { MyAssignment, Submission } from "@/shared/lib/work";
import { RichText } from "@/shared/lesson/RichText";
import { Button } from "@/shared/ui/Button";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { ErrorState } from "@/shared/ui/ErrorState";
import { FileLinks } from "@/shared/ui/FileLinks";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { RubricList, maxOf } from "@/shared/ui/Rubric";
import { DraftEditor } from "./DraftEditor";
import { stateOf, SubmissionView } from "./SubmissionView";

function Work({ a, enrollmentId, reload }: { a: MyAssignment; enrollmentId: string; reload: () => Promise<MyAssignment | undefined> }) {
  const client = useQueryClient();
  const draft = a.submissions.find((s) => s.state === "draft");
  const sent = a.submissions.filter((s) => s.state !== "draft");
  const latest = sent[0];
  const start = useMutation({
    mutationFn: () => api<Submission>(`/enrollments/${enrollmentId}/assignments/${a.id}/submissions`, { method: "POST" }),
    onSuccess: reload,
  });
  const submitted = async () => {
    await reload();
    void client.invalidateQueries({ queryKey: ["enrollment", enrollmentId] });
    void client.invalidateQueries({ queryKey: ["enrollments"] });
  };
  const state = draft ? "draft" : latest ? stateOf(latest) : "none";

  return (
    <>
      <PageBand
        back={{ to: `/hoc/${enrollmentId}`, label: t("sub.back") }}
        lead={t("sub.lead")}
        title={a.title}
        meta={
          <p>
            {a.dueAt ? `${t("sub.due", { time: formatTime(a.dueAt) })}. ` : ""}
            {t("sub.facts", { percent: a.passPercent, max: maxOf(a.rubric), left: a.submissionsLeft })}
          </p>
        }
        aside={
          <div className="grid justify-items-start gap-3">
            <p role="status" className="text-question font-bold">
              {t(`sub.now.${state}`)}
            </p>
            {a.canStart && !draft && (
              <Button look="cta" disabled={start.isPending} onClick={() => start.mutate()}>
                {t(latest ? "sub.again" : "sub.start")}
              </Button>
            )}
            <ErrorLine error={start.error} />
          </div>
        }
      />
      <PageBody>
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
            {/* Bài bị trả lại thì lời phê đứng trước, rồi mới tới chỗ sửa. */}
            {draft && latest?.state === "returned" && latest.feedback && (
              <section className="border-l-8 border-bad bg-paper p-4">
                <h2 className="font-bold">{t("sub.returnedWhy")}</h2>
                <p className="max-w-[70ch] break-words whitespace-pre-wrap">{latest.feedback}</p>
              </section>
            )}
            <section className="grid max-w-[75ch] gap-3">
              <h2 className="text-section font-bold">{t("sub.task")}</h2>
              <RichText doc={a.instructions} />
              {a.template && (
                <div>
                  <p className="font-semibold">{t("sub.template")}</p>
                  <FileLinks files={[a.template]} />
                </div>
              )}
            </section>
            {draft && <DraftEditor key={draft.id} draft={draft} dueAt={a.dueAt} reload={async () => (await reload())?.submissions.find((s) => s.id === draft.id)} onSubmitted={submitted} />}
            {sent.length > 0 && (
              <section className="grid gap-2">
                <h2 className="text-section font-bold">{t("sub.history")}</h2>
                {sent.map((s, i) => (
                  <SubmissionView key={s.id} item={s} rubric={a.rubric} enrollmentId={enrollmentId} title={a.title} open={i === 0 && !draft} />
                ))}
              </section>
            )}
          </div>
          <aside className="grid gap-2">
            <h2 className="text-section font-bold">{t("sub.rubric")}</h2>
            <RubricList rubric={a.rubric} />
            {a.peerReviews > 0 && <p className="text-table text-muted">{t("sub.peerNote", { n: a.peerReviews })}</p>}
          </aside>
        </div>
      </PageBody>
    </>
  );
}

export function AssignmentPage() {
  const { enrollmentId = "", assignmentId = "" } = useParams();
  const query = useQuery({
    queryKey: ["my-assignment", enrollmentId, assignmentId],
    queryFn: ({ signal }) => api<MyAssignment>(`/enrollments/${enrollmentId}/assignments/${assignmentId}`, { signal }),
  });
  if (!query.data) return <PageBody>{query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={6} />}</PageBody>;
  return (
    <>
      {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
      <Work key={assignmentId} a={query.data} enrollmentId={enrollmentId} reload={async () => (await query.refetch()).data} />
    </>
  );
}
