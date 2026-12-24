import { useMemo } from "react";
import { t } from "@/shared/i18n";
import { LessonBlocks } from "@/shared/lesson/LessonBlocks";
import { previewGrader } from "./grade";
import type { Snapshot } from "./saver";
import { ScormPreview } from "./ScormLesson";

export function Preview({ snap, phone }: { snap: Snapshot; phone: boolean }) {
  const { content, assets, lesson } = snap;
  const blocks = content.blocks;
  // Đổi nội dung thì chấm lại từ đầu.
  const grade = useMemo(() => previewGrader(blocks ?? []), [blocks]);
  return (
    <div className={`mx-auto grid w-full min-w-0 grid-cols-[minmax(0,1fr)] gap-6 bg-paper py-6 ${phone ? "max-w-[360px] rounded-dialog border-8 border-ink px-3" : "max-w-[70ch] px-4"}`}>
      <div>
        <h2 className={`break-words ${phone ? "text-section font-bold" : "title-page"}`}>{content.title || t("lesson.untitled")}</h2>
        {content.minutes && <p className="text-table text-muted">{t("editor.minutesShort", { n: content.minutes })}</p>}
      </div>
      {lesson.scorm ? <ScormPreview key={lesson.scorm.packageId} scorm={lesson.scorm} /> : <LessonBlocks blocks={blocks ?? []} assets={assets} onAnswer={grade} />}
    </div>
  );
}
