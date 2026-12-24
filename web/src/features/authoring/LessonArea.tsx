import { useEffect, type RefObject } from "react";
import { t } from "@/shared/i18n";
import { Button } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { Blocks } from "./Blocks";
import { Conflict } from "./Conflict";
import { LessonPanel } from "./LessonPanel";
import { Preview } from "./Preview";
import type { LessonSaver } from "./saver";
import { SaveLine } from "./SaveLine";
import { ScormEditor } from "./ScormLesson";
import { useLesson, useSnapshot } from "./store";
import type { Version } from "./types";

export type View = "edit" | "preview" | "phone";

type Props = {
  version: Version;
  lessonId: string;
  view: View;
  onView: (view: View) => void;
  onOpen: (lessonId: string) => void;
  jump: string;
  onJumped: () => void;
  titleRef: RefObject<HTMLTextAreaElement | null>;
  onOutline: () => void;
  onProps: () => void;
  panel: (content: React.ReactNode) => React.ReactNode;
};

function Loaded({ saver, ...p }: Props & { saver: LessonSaver }) {
  const snap = useSnapshot(saver);
  const editable = p.version.can.edit && snap.status !== "locked";
  const view = !editable && p.view === "edit" ? "preview" : p.view;
  const scorm = snap.lesson.scorm !== null;

  // Ctrl+S lưu ngay, cho người quen tay.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      void saver.flush();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [saver]);

  const { jump, onJumped } = p;
  useEffect(() => {
    if (!jump) return;
    const target = document.getElementById(`sua-${jump}`) ?? document.getElementById(`khoi-${jump}`);
    target?.focus();
    target?.scrollIntoView({ block: "start" });
    onJumped();
  }, [jump, onJumped]);

  const views: View[] = editable ? ["edit", "preview", "phone"] : ["preview", "phone"];
  return (
    <>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2 lg:hidden">
            <Button onClick={p.onOutline}>{t("outline.title")}</Button>
            <Button onClick={p.onProps}>{t("editor.props")}</Button>
            {/* Trên điện thoại không cần xem cỡ điện thoại: một nút đổi qua lại là đủ. */}
            {editable && (
              <Button className="md:hidden" aria-pressed={view !== "edit"} onClick={() => p.onView(view === "edit" ? "preview" : "edit")}>
                {t(view === "edit" ? "editor.view.preview" : "editor.view.edit")}
              </Button>
            )}
          </div>
          {(editable || snap.status !== "clean") && <SaveLine saver={saver} snap={snap} />}
          <div role="group" aria-label={t("editor.view")} className="ml-auto flex flex-wrap rounded-field border border-control max-md:hidden">
            {views.map((v) => (
              <button key={v} type="button" aria-pressed={view === v} className="min-h-11 rounded-field px-3 font-semibold aria-pressed:bg-ink aria-pressed:text-paper" onClick={() => p.onView(v)}>
                {t(`editor.view.${v}`)}
              </button>
            ))}
          </div>
        </div>
        {snap.status === "conflict" && snap.theirs ? (
          <Conflict saver={saver} snap={snap} onOpen={p.onOpen} />
        ) : (
          <>
            {/* Ẩn chứ không gỡ: tệp đang tải lên vẫn chạy khi xem trước. */}
            {p.version.can.edit && (
              <div className={view === "edit" && editable ? "grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 bg-paper p-3 md:p-6" : "hidden"}>
                <label className="grid gap-1">
                  <span className="text-table font-semibold">{t("editor.lessonTitle")}</span>
                  <textarea
                    ref={p.titleRef}
                    rows={1}
                    maxLength={200}
                    className="field-sizing-content w-full text-section font-bold resize-none rounded-field border border-control bg-paper px-3 py-1"
                    value={snap.content.title}
                    onChange={(e) => saver.change((c) => ({ ...c, title: e.target.value.replace(/\n/g, " ") }))}
                    onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
                  />
                </label>
                {scorm ? <ScormEditor saver={saver} snap={snap} /> : <Blocks saver={saver} snap={snap} courseId={p.version.course.id} />}
              </div>
            )}
            {view !== "edit" && <Preview snap={snap} phone={view === "phone"} />}
          </>
        )}
      </div>
      {p.panel(<LessonPanel saver={saver} snap={snap} editable={editable} reviewing={p.version.can.review} />)}
    </>
  );
}

/** Cột giữa và khung thuộc tính của một bài. Gắn lại theo mã bài. */
export function LessonArea(props: Props) {
  const { saver, error, refetch } = useLesson(props.lessonId);
  if (saver) return <Loaded key={props.lessonId} saver={saver} {...props} />;
  return (
    <div>
      {error ? <ErrorState error={error} onRetry={refetch} /> : <Loading rows={6} />}
      <div className="mt-2 lg:hidden">
        <Button onClick={props.onOutline}>{t("outline.title")}</Button>
      </div>
    </div>
  );
}
