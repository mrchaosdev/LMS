import { useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { sendFile } from "./upload";
import { Uploader } from "./Uploader";
import type { OutlineActions } from "./outlineActions";

/** Thêm bài vào một chương. `chapter` trống là thêm chương mới kèm bài đầu tiên. */
type Props = { chapter: string | null; taken?: string[]; actions: OutlineActions; onClose: () => void };

export function AddLesson({ chapter, taken = [], actions, onClose }: Props) {
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [scorm, setScorm] = useState(false);
  const clash = chapter === null && taken.includes(name.trim());
  const into = clash ? "" : (chapter ?? name).trim();
  const create = (lessonTitle: string, scormPackageId?: string) =>
    actions.add.mutate({ chapter: into, title: lessonTitle, ...(scormPackageId ? { scormPackageId } : {}) }, { onSuccess: onClose });
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!scorm && into && title.trim() && !actions.busy) create(title.trim());
  };
  const upload = async (file: File, signal: AbortSignal, onPercent: (n: number) => void) => {
    const made = await sendFile<{ id: string; title: string }>("/scorm/packages", file, "application/zip", signal, onPercent);
    create((title.trim() || made.title || file.name).slice(0, 200), made.id);
  };
  return (
    <form className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 border-l-8 border-safety bg-surface p-3" onSubmit={send}>
      {chapter === null && <Field label={t("outline.chapterName")} autoFocus required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} error={clash ? t("outline.chapterTaken") : undefined} />}
      <fieldset className="grid">
        <legend className="font-semibold">{t("outline.kind")}</legend>
        {[false, true].map((value) => (
          <label key={String(value)} className="flex min-h-11 items-center gap-3">
            <input type="radio" className="size-5 shrink-0 accent-brand" checked={scorm === value} onChange={() => setScorm(value)} />
            {t(value ? "outline.kindScorm" : "outline.kindOwn")}
          </label>
        ))}
      </fieldset>
      <Field label={t("outline.lessonName")} autoFocus={chapter !== null} required={!scorm} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} {...(scorm ? { hint: t("outline.scormName") } : {})} />
      <div className="flex flex-wrap gap-2">
        {scorm ? (
          into ? (
            <Uploader kind="scorm" label={t("outline.pickScorm")} run={upload} />
          ) : (
            <p className="text-table">{t("outline.nameFirst")}</p>
          )
        ) : (
          <Button type="submit" look="primary" disabled={!into || !title.trim() || actions.busy}>
            {t(chapter === null ? "outline.createChapter" : "outline.create")}
          </Button>
        )}
        <Button onClick={onClose}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}
