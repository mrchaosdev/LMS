import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { formatTime, t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { useIsAdmin, useMe } from "@/shared/lib/session";
import { Button, buttonClass } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { TextArea } from "@/shared/ui/TextArea";
import { commentsKey, versionKey, type Version } from "./types";

/** Thêm góp ý cho cả bản hoặc một bài. */
export function CommentForm({ versionId, lessonId }: { versionId: string; lessonId?: string }) {
  const client = useQueryClient();
  const [body, setBody] = useState("");
  const add = useMutation({
    mutationFn: () => api(`/course-versions/${versionId}/comments`, { method: "POST", body: { body: body.trim(), ...(lessonId ? { lessonId } : {}) } }),
    onSuccess: async () => {
      setBody("");
      await Promise.all([client.invalidateQueries({ queryKey: commentsKey(versionId) }), client.invalidateQueries({ queryKey: versionKey(versionId) })]);
    },
  });
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (body.trim() && !add.isPending) add.mutate();
  };
  return (
    <form className="grid gap-2" onSubmit={send}>
      <TextArea label={t(lessonId ? "review.commentLesson" : "review.commentAll")} rows={3} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
      {add.error && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(add.error)}
        </p>
      )}
      <Button type="submit" className="justify-self-start" disabled={!body.trim() || add.isPending}>
        {t("review.addComment")}
      </Button>
    </form>
  );
}

/** Kết luận của người duyệt: xuất bản hoặc trả lại. */
export function ReviewPanel({ version }: { version: Version }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const me = useMe().data;
  const admin = useIsAdmin();
  // Quản trị duyệt bài mình gửi thì được, nhưng nhật ký ghi lại.
  const own = admin && me?.fullName === version.submittedBy;
  const [deciding, setDeciding] = useState<"publish" | "return" | null>(null);
  const [comment, setComment] = useState("");
  const decide = useMutation({
    mutationFn: (decision: "publish" | "return") =>
      api(`/course-versions/${version.id}/review`, { method: "POST", body: { decision, ...(comment.trim() ? { comment: comment.trim() } : {}) } }),
    onSuccess: async (_, decision) => {
      await client.invalidateQueries({ queryKey: ["reviews"] });
      void navigate("/duyet", { state: { done: t(decision === "publish" ? "review.published" : "review.returned", { title: version.course.title, n: version.number }) } });
    },
    onError: () => void client.invalidateQueries({ queryKey: versionKey(version.id) }),
  });
  const blocked = version.openComments > 0;
  return (
    <section aria-label={t("review.title")} className="grid gap-3 border-t-6 border-brand bg-paper p-4">
      <h2 className="text-section font-bold">{t("review.title")}</h2>
      {version.submittedBy && version.submittedAt && <p>{t("submit.by", { name: version.submittedBy, time: formatTime(version.submittedAt) })}</p>}
      {version.changes && <p className="break-words whitespace-pre-line">{version.changes}</p>}
      {own && <p className="border-l-8 border-signal pl-3 font-semibold">{t("review.self")}</p>}
      {blocked && (
        <p id="blocked" className="font-semibold text-wait">
          {t("review.blocked", { n: version.openComments })}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonClass("cta")} disabled={blocked} aria-describedby={blocked ? "blocked" : undefined} onClick={() => setDeciding("publish")}>
          {t("review.publish")}
        </button>
        <Button onClick={() => setDeciding("return")}>{t("review.return")}</Button>
      </div>
      <Dialog
        open={deciding !== null}
        onClose={() => {
          setDeciding(null);
          decide.reset();
        }}
        title={t(deciding === "return" ? "review.return" : "review.publish")}
        description={t(deciding === "return" ? "review.returnHint" : "review.publishHint")}
      >
        <div className="grid gap-3">
          {deciding === "publish" && own && <p className="font-semibold">{t("review.self")}</p>}
          <TextArea label={t(deciding === "return" ? "review.reason" : "review.note")} rows={3} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} />
          {decide.error && (
            <p role="alert" className="font-semibold text-bad">
              {errorText(decide.error)}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button look="primary" disabled={decide.isPending || (deciding === "return" && !comment.trim())} onClick={() => deciding && decide.mutate(deciding)}>
              {t(deciding === "return" ? "review.returnYes" : "review.publishYes", { n: version.number })}
            </Button>
            <Button onClick={() => setDeciding(null)}>{t("common.cancel")}</Button>
          </div>
        </div>
      </Dialog>
    </section>
  );
}
