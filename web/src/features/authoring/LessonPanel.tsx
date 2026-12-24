import { useEffect, useState } from "react";
import { t } from "@/shared/i18n";
import { ExportButton } from "@/shared/ui/ExportButton";
import { Field } from "@/shared/ui/Field";
import { Comments } from "./Comments";
import { CommentForm } from "./ReviewPanel";
import type { LessonSaver, Snapshot } from "./saver";

function Minutes({ value, onChange }: { value: number | null; onChange: (n: number | null) => void }) {
  const [text, setText] = useState(value?.toString() ?? "");
  useEffect(() => setText(value?.toString() ?? ""), [value]);
  const n = Number(text);
  const bad = text !== "" && !(Number.isInteger(n) && n >= 1 && n <= 600);
  return (
    <Field
      label={t("editor.minutes")}
      inputMode="numeric"
      value={text}
      error={bad ? t("editor.minutesBad") : undefined}
      hint={t("editor.minutesHint")}
      onChange={(e) => {
        const next = e.target.value.trim();
        setText(next);
        const number = Number(next);
        if (next === "") onChange(null);
        else if (Number.isInteger(number) && number >= 1 && number <= 600) onChange(number);
      }}
    />
  );
}

/** Thuộc tính của bài đang mở và góp ý dành cho nó. */
type Props = { saver: LessonSaver; snap: Snapshot; editable: boolean; reviewing: boolean };

export function LessonPanel({ saver, snap, editable, reviewing }: Props) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {editable && (
        <>
          <Minutes value={snap.content.minutes} onChange={(minutes) => saver.change((c) => ({ ...c, minutes }))} />
          <label className="flex min-h-11 items-start gap-3 py-2">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-brand" checked={snap.content.required} onChange={(e) => saver.change((c) => ({ ...c, required: e.target.checked }))} />
            <span>
              <b className="block">{t("editor.required")}</b>
              <span className="text-table text-muted">{t("editor.requiredHint")}</span>
            </span>
          </label>
        </>
      )}
      {/* Gói lấy từ bản đã lưu trên máy chủ, nên đợi lưu xong. Bài SCORM thì không xuất lại. */}
      {!reviewing && !snap.lesson.scorm && snap.status === "clean" && <ExportButton path={`/lessons/${snap.lesson.id}/scorm.zip`} fileName="bai.zip" label={t("scorm.downloadLesson")} />}
      <Comments versionId={snap.lesson.versionId} lessonId={snap.lesson.id} />
      {reviewing && <CommentForm key={snap.lesson.id} versionId={snap.lesson.versionId} lessonId={snap.lesson.id} />}
    </div>
  );
}
