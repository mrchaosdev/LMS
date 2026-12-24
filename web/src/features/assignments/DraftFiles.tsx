import { useRef, useState } from "react";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import { sendFile, uploadError } from "@/shared/lib/upload";
import type { Submission, SubmissionFile } from "@/shared/lib/work";
import { Button, buttonClass } from "@/shared/ui/Button";
import { FileLinks } from "@/shared/ui/FileLinks";

const MEDIA = [".mp4", ".webm"];
const ACCEPT = [".png", ".jpg", ".jpeg", ".webp", ".pdf", ".docx", ".xlsx", ".pptx", ...MEDIA];
const MAX = 20;

const extension = (name: string) => name.slice(name.lastIndexOf(".")).toLowerCase();

/** Chặn sớm tệp sai đuôi hoặc quá lớn, khỏi đợi tải xong mới báo. */
function refuse(file: File) {
  const ext = extension(file.name);
  if (!ACCEPT.includes(ext)) return t("upload.wrongType", { name: file.name, types: ACCEPT.join(", ") });
  const mb = MEDIA.includes(ext) ? 500 : 50;
  return file.size > mb * 1024 * 1024 ? t("upload.tooBig", { name: file.name, mb }) : "";
}

export function DraftFiles({ draft, onChanged, onBusy }: { draft: Submission; onChanged: () => Promise<unknown>; onBusy: (busy: boolean) => void }) {
  const [sending, setSending] = useState<{ name: string; percent: number } | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [removing, setRemoving] = useState("");
  const abort = useRef<AbortController | null>(null);
  const room = MAX - draft.files.length;

  const upload = async (picked: File[]) => {
    const found: string[] = [];
    if (picked.length > room) found.push(t("sub.tooMany", { max: MAX }));
    const controller = new AbortController();
    abort.current = controller;
    onBusy(true);
    for (const file of picked.slice(0, room)) {
      const why = refuse(file);
      if (why) {
        found.push(why);
        continue;
      }
      setSending({ name: file.name, percent: 0 });
      try {
        const name = encodeURIComponent(file.name.slice(-200));
        await sendFile<SubmissionFile>(`/submissions/${draft.id}/files?name=${name}`, file, "application/octet-stream", controller.signal, (percent) => setSending({ name: file.name, percent }));
        await onChanged();
      } catch (e) {
        if (controller.signal.aborted) break;
        found.push(`${file.name}: ${uploadError(e)}`);
      }
    }
    setSending(null);
    setProblems(found);
    onBusy(false);
  };
  const remove = async (file: SubmissionFile) => {
    setRemoving(file.id);
    setProblems([]);
    try {
      await api(`/submission-files/${file.id}`, { method: "DELETE" });
      await onChanged();
    } catch (e) {
      setProblems([uploadError(e)]);
    }
    setRemoving("");
  };

  return (
    <div role="group" aria-label={t("sub.files")} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      <p className="font-semibold">{t("sub.files")}</p>
      <p className="text-table text-muted">{t("sub.filesHint")}</p>
      {draft.files.length > 0 && (
        <FileLinks
          files={draft.files}
          action={(f) => (
            <Button disabled={removing === f.id} aria-label={t("sub.removeFile", { name: f.fileName })} onClick={() => void remove(f as SubmissionFile)}>
              {t("sub.remove")}
            </Button>
          )}
        />
      )}
      {sending ? (
        <div className="grid justify-items-start gap-2 border-l-8 border-signal bg-surface p-3">
          <p role="status" className="break-all">
            {t("sub.uploading", { name: sending.name, percent: sending.percent })}
          </p>
          <progress className="h-3 w-full accent-brand" max={100} value={sending.percent} aria-label={sending.name} />
          <Button onClick={() => abort.current?.abort()}>{t("common.cancel")}</Button>
        </div>
      ) : (
        room > 0 && (
          <label className={buttonClass("quiet", "cursor-pointer justify-self-start has-focus-visible:ring-3 has-focus-visible:ring-ink")}>
            {t("sub.addFiles")}
            <input
              type="file"
              multiple
              accept={ACCEPT.join(",")}
              className="sr-only"
              onChange={(e) => {
                const picked = [...(e.target.files ?? [])];
                e.target.value = "";
                if (picked.length) void upload(picked);
              }}
            />
          </label>
        )
      )}
      {problems.length > 0 && (
        <ul role="alert" className="border-l-8 border-bad pl-3 font-semibold break-words text-bad">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
