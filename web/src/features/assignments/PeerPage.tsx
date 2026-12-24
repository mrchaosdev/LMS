import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { useBlocker, useParams } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { PeerReview } from "@/shared/lib/work";
import { RichText } from "@/shared/lesson/RichText";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { ErrorState } from "@/shared/ui/ErrorState";
import { FileLinks } from "@/shared/ui/FileLinks";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { complete, RubricInputs, RubricList } from "@/shared/ui/Rubric";
import { TextArea } from "@/shared/ui/TextArea";

function Review({ review }: { review: PeerReview }) {
  const client = useQueryClient();
  const [scores, setScores] = useState(review.scores);
  const [comment, setComment] = useState(review.comment);
  const [dirty, setDirty] = useState(false);
  const [asking, setAsking] = useState(false);
  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const save = useMutation({
    mutationFn: (done: boolean) => api<PeerReview>(`/submissions/${review.submissionId}/peer-review`, { method: "PUT", body: { scores, comment, done } }),
    onSuccess: (saved) => {
      setDirty(false);
      setAsking(false);
      client.setQueryData(["peer-review", review.submissionId], saved);
      void client.invalidateQueries({ queryKey: ["peer-reviews"] });
    },
  });
  const ready = complete(review.rubric, scores) && comment.trim() !== "";
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (ready) setAsking(true);
  };
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_420px]">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
        <details className="bg-paper p-4">
          <summary className="min-h-11 cursor-pointer py-2 font-bold">{t("sub.task")}</summary>
          <RichText doc={review.instructions} />
        </details>
        <section className="grid gap-3 bg-paper p-4">
          <h2 className="text-section font-bold">{t("peer.work")}</h2>
          {review.body && <p className="max-w-[70ch] break-words whitespace-pre-wrap">{review.body}</p>}
          {review.files.length > 0 && <FileLinks files={review.files} />}
        </section>
      </div>
      {review.done ? (
        <div className="grid gap-3 bg-paper p-4">
          <p role="status" className="border-l-8 border-ok pl-3 font-semibold">
            {t("peer.sent")}
          </p>
          <RubricList rubric={review.rubric} scores={review.scores} />
          <p className="break-words whitespace-pre-wrap">{review.comment}</p>
        </div>
      ) : (
        <form className="grid grid-cols-[minmax(0,1fr)] gap-3 bg-paper p-4" onSubmit={send}>
          <RubricInputs
            rubric={review.rubric}
            scores={scores}
            onChange={(next) => {
              setScores(next);
              setDirty(true);
            }}
          />
          <TextArea
            label={t("peer.comment")}
            hint={t("peer.commentHint")}
            rows={6}
            maxLength={10000}
            value={comment}
            onChange={(e) => {
              setComment(e.target.value);
              setDirty(true);
            }}
          />
          <ErrorLine error={save.error} />
          <p role="status" className="text-table">
            {save.isSuccess && !dirty ? t("mark.saved") : ""}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" look="primary" disabled={!ready || save.isPending}>
              {t("peer.send")}
            </Button>
            <Button disabled={!dirty || save.isPending} onClick={() => save.mutate(false)}>
              {t("mark.save")}
            </Button>
          </div>
          {!ready && <p className="text-table text-muted">{t("peer.need")}</p>}
        </form>
      )}
      <Dialog open={asking} onClose={() => setAsking(false)} title={t("peer.ask")} description={t("peer.askHint")}>
        <div className="grid gap-3">
          <ErrorLine error={save.error} />
          <div className="flex flex-wrap gap-2">
            <Button look="primary" disabled={save.isPending} onClick={() => save.mutate(true)}>
              {t("peer.send")}
            </Button>
            <Button onClick={() => setAsking(false)}>{t("sub.keepEditing")}</Button>
          </div>
        </div>
      </Dialog>
      <Dialog open={blocker.state === "blocked"} onClose={() => blocker.reset?.()} title={t("leave.title")} description={t("leave.form")}>
        <div className="flex flex-wrap gap-2">
          <Button look="primary" onClick={() => blocker.reset?.()}>
            {t("leave.stay")}
          </Button>
          <Button onClick={() => blocker.proceed?.()}>{t("leave.go")}</Button>
        </div>
      </Dialog>
    </div>
  );
}

export function PeerPage() {
  const { submissionId = "" } = useParams();
  const query = useQuery({
    queryKey: ["peer-review", submissionId],
    queryFn: ({ signal }) => api<PeerReview>(`/submissions/${submissionId}/peer-review`, { signal }),
    refetchOnWindowFocus: false,
  });
  return (
    <>
      <PageBand back={{ to: "/nhan-xet", label: t("peer.back") }} title={query.data?.assignmentTitle ?? t("nav.peer")} lead={t("peer.lead")} />
      <PageBody>{query.data ? <Review key={submissionId} review={query.data} /> : query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={6} />}</PageBody>
    </>
  );
}
