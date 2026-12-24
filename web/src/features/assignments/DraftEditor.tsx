import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { formatTime, t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { Submission } from "@/shared/lib/work";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { SaveState } from "@/shared/ui/SaveState";
import { TextArea } from "@/shared/ui/TextArea";
import { DraftFiles } from "./DraftFiles";
import { useDraft } from "./useDraft";

type Props = { draft: Submission; dueAt: string | null; reload: () => Promise<Submission | undefined>; onSubmitted: () => Promise<unknown> };

export function DraftEditor({ draft, dueAt, reload, onSubmitted }: Props) {
  const work = useDraft(draft, reload);
  const [asking, setAsking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const late = dueAt !== null && new Date(dueAt).getTime() < Date.now();
  const empty = !work.body.trim() && draft.files.length === 0;
  const submit = useMutation({
    mutationFn: async () => {
      if (!(await work.save())) throw new Error(t("sub.notSaved"));
      await api<Submission>(`/submissions/${draft.id}/submission`, { method: "POST" });
    },
    onSuccess: async () => {
      work.clear();
      setAsking(false);
      await onSubmitted();
    },
  });
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!empty && !uploading) setAsking(true);
  };

  return (
    <form className="grid grid-cols-[minmax(0,1fr)] gap-4 bg-paper p-4" onSubmit={send}>
      <h2 className="text-section font-bold">{t("sub.draft", { n: draft.number })}</h2>
      {work.theirs && (
        <div role="alert" className="grid gap-2 border-l-8 border-signal bg-surface p-3">
          <p className="font-semibold">{t("sub.conflict")}</p>
          <details>
            <summary className="min-h-11 cursor-pointer py-2 underline underline-offset-4">{t("sub.conflictSee")}</summary>
            <p className="max-h-60 overflow-y-auto break-words whitespace-pre-wrap">{work.theirs.body || t("sub.noText")}</p>
          </details>
          <div className="flex flex-wrap gap-2">
            <Button look="primary" onClick={() => work.resolve(true)}>
              {t("sub.keepMine")}
            </Button>
            <Button onClick={() => work.resolve(false)}>{t("sub.useTheirs")}</Button>
          </div>
        </div>
      )}
      <div className="grid gap-1">
        <TextArea label={t("sub.body")} rows={12} maxLength={50000} value={work.body} onChange={(e) => work.change(e.target.value)} />
        <SaveState status={work.status} />
        {work.error && (
          <p role="alert" className="font-semibold text-bad">
            {work.error}
          </p>
        )}
      </div>
      <DraftFiles draft={draft} onChanged={reload} onBusy={setUploading} />
      <div className="flex flex-wrap items-center gap-3 border-t-2 border-ink pt-3">
        <Button type="submit" look="cta" disabled={empty || uploading || Boolean(work.theirs)}>
          {t("sub.submit")}
        </Button>
        <p className="text-table text-muted">{t(empty ? "sub.needSomething" : uploading ? "sub.waitUpload" : "sub.submitHint")}</p>
      </div>
      <Dialog open={asking} onClose={() => setAsking(false)} title={t("sub.ask", { n: draft.number })} description={t("sub.askHint", { files: draft.files.length })}>
        <div className="grid gap-3">
          {late && dueAt && <p className="font-semibold text-wait">{t("sub.late", { time: formatTime(dueAt) })}</p>}
          <ErrorLine error={submit.error} />
          <div className="flex flex-wrap gap-2">
            <Button look="primary" disabled={submit.isPending} onClick={() => submit.mutate()}>
              {t("sub.confirm")}
            </Button>
            <Button onClick={() => setAsking(false)}>{t("sub.keepEditing")}</Button>
          </div>
        </div>
      </Dialog>
    </form>
  );
}
