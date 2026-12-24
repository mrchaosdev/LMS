import { ChevronDown, ChevronUp, Pencil, Plus } from "lucide-react";
import { useId, useState } from "react";
import { t } from "@/shared/i18n";
import { errorText } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { Field, INPUT } from "@/shared/ui/Field";
import { AddLesson } from "./AddLesson";
import type { OutlineActions } from "./outlineActions";
import type { Chapter, OutlineLesson, Version } from "./types";

const ICON = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-field hover:bg-selected disabled:opacity-40";

const swap = <T,>(list: T[], a: number, b: number) => {
  const next = [...list];
  [next[a], next[b]] = [next[b]!, next[a]!];
  return next;
};

function ChapterHead({ chapters, index, actions, editable }: { chapters: Chapter[]; index: number; actions: OutlineActions; editable: boolean }) {
  const chapter = chapters[index]!;
  const [name, setName] = useState<string | null>(null);
  const taken = chapters.some((c, i) => i !== index && c.title === name?.trim());
  const apply = () => {
    const title = name?.trim();
    if (title && !taken && title !== chapter.title) actions.arrange.mutate(chapters.map((c, i) => (i === index ? { ...c, title } : c)));
    if (!taken) setName(null);
  };
  if (name !== null)
    return (
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          apply();
        }}
      >
        <Field label={t("outline.chapterName")} autoFocus maxLength={200} value={name} onChange={(e) => setName(e.target.value)} error={taken ? t("outline.chapterTaken") : undefined} />
        <div className="flex gap-2">
          <Button type="submit" look="primary">
            {t("outline.rename")}
          </Button>
          <Button onClick={() => setName(null)}>{t("common.cancel")}</Button>
        </div>
      </form>
    );
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-2">
      <h3 className="min-w-0 flex-1 basis-32 font-bold break-words">{chapter.title}</h3>
      {editable && (
        <div className="flex flex-wrap">
          <button type="button" className={ICON} aria-label={t("outline.renameChapter", { name: chapter.title })} title={t("outline.rename")} onClick={() => setName(chapter.title)}>
            <Pencil className="size-4" aria-hidden="true" />
          </button>
          <button type="button" className={ICON} aria-label={t("outline.chapterUp", { name: chapter.title })} title={t("block.up")} disabled={index === 0 || actions.busy} onClick={() => actions.arrange.mutate(swap(chapters, index, index - 1))}>
            <ChevronUp className="size-5" aria-hidden="true" />
          </button>
          <button type="button" className={ICON} aria-label={t("outline.chapterDown", { name: chapter.title })} title={t("block.down")} disabled={index === chapters.length - 1 || actions.busy} onClick={() => actions.arrange.mutate(swap(chapters, index, index + 1))}>
            <ChevronDown className="size-5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

type ToolsProps = { chapters: Chapter[]; at: number; lesson: OutlineLesson; actions: OutlineActions; onRename: () => void; onAskRemove: () => void };

/** Việc làm với bài đang mở. */
function LessonTools({ chapters, at, lesson, actions, onRename, onAskRemove }: ToolsProps) {
  const id = useId();
  const chapter = chapters[at]!;
  const index = chapter.lessons.findIndex((l) => l.id === lesson.id);
  const reorder = (to: number) => actions.arrange.mutate(chapters.map((c, i) => (i === at ? { ...c, lessons: swap(c.lessons, index, to) } : c)));
  const moveTo = (target: number) =>
    actions.arrange.mutate(
      chapters
        .map((c, i) => (i === at ? { ...c, lessons: c.lessons.filter((l) => l.id !== lesson.id) } : i === target ? { ...c, lessons: [...c.lessons, lesson] } : c))
        .filter((c) => c.lessons.length > 0),
    );
  return (
    <div role="group" aria-label={t("outline.tools", { name: lesson.title })} className="grid grid-cols-[minmax(0,1fr)] gap-2 pt-1 pb-3 pl-3">
      <div className="flex flex-wrap gap-1">
        <Button onClick={onRename}>{t("outline.rename")}</Button>
        <Button disabled={actions.busy} onClick={() => actions.copy.mutate(lesson.id)}>
          {t("block.copy")}
        </Button>
        <Button disabled={index === 0 || actions.busy} onClick={() => reorder(index - 1)}>
          {t("block.up")}
        </Button>
        <Button disabled={index === chapter.lessons.length - 1 || actions.busy} onClick={() => reorder(index + 1)}>
          {t("block.down")}
        </Button>
        <Button disabled={actions.busy} onClick={onAskRemove}>
          {t("block.remove")}
        </Button>
      </div>
      {chapters.length > 1 && (
        <div className="grid gap-1">
          <label htmlFor={id} className="text-table font-semibold">
            {t("outline.moveTo")}
          </label>
          <select id={id} className={INPUT} disabled={actions.busy} value={at} onChange={(e) => moveTo(Number(e.target.value))}>
            {chapters.map((c, i) => (
              <option key={c.title} value={i}>
                {c.title}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}

type Props = { version: Version; current: string; actions: OutlineActions; onOpen: (lessonId: string) => void; onRename: () => void };

export function Outline({ version, current, actions, onOpen, onRename }: Props) {
  const { chapters } = version;
  const editable = version.can.edit;
  const [adding, setAdding] = useState<number | "new" | null>(null);
  const [removing, setRemoving] = useState<OutlineLesson | null>(null);
  return (
    <nav aria-label={t("outline.title")} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      {actions.error ? (
        <div role="alert" className="border-l-8 border-bad pl-3">
          <p className="font-semibold text-bad">{actions.stale ? t("outline.stale") : errorText(actions.error)}</p>
          <Button onClick={actions.clear}>{t("common.close")}</Button>
        </div>
      ) : null}
      {chapters.length === 0 && <p className="text-muted">{t(editable ? "outline.empty" : "outline.emptyLocked")}</p>}
      {chapters.map((chapter, at) => (
        <section key={chapter.title} aria-label={chapter.title} className="grid grid-cols-[minmax(0,1fr)] gap-1 border-t-2 border-ink pt-2">
          <ChapterHead chapters={chapters} index={at} actions={actions} editable={editable} />
          <ul className="grid grid-cols-[minmax(0,1fr)]">
            {chapter.lessons.map((lesson) => {
              const here = lesson.id === current;
              return (
                <li key={lesson.id} className={`border-b border-line ${here ? "bg-selected" : ""}`}>
                  <button type="button" aria-current={here ? "page" : undefined} className="block min-h-11 w-full px-2 py-2 text-left hover:bg-selected" onClick={() => onOpen(lesson.id)}>
                    <span className={`block break-words ${here ? "font-bold" : ""}`}>{lesson.title}</span>
                    <span className="text-table text-muted">
                      {lesson.scorm ? t("outline.scorm") : t("outline.blocks", { n: lesson.blocks })}
                      {lesson.required ? "" : `. ${t("editor.optional")}`}
                    </span>
                  </button>
                  {here && editable && <LessonTools chapters={chapters} at={at} lesson={lesson} actions={actions} onRename={onRename} onAskRemove={() => setRemoving(lesson)} />}
                </li>
              );
            })}
          </ul>
          {editable &&
            (adding === at ? (
              <AddLesson chapter={chapter.title} actions={actions} onClose={() => setAdding(null)} />
            ) : (
              <button type="button" className="flex min-h-11 items-center gap-2 px-2 text-left font-semibold underline-offset-4 hover:underline" onClick={() => setAdding(at)}>
                <Plus className="size-4" aria-hidden="true" />
                {t("outline.addLesson")}
                <span className="sr-only">: {chapter.title}</span>
              </button>
            ))}
        </section>
      ))}
      {editable &&
        (adding === "new" || chapters.length === 0 ? (
          <AddLesson chapter={null} taken={chapters.map((c) => c.title)} actions={actions} onClose={() => setAdding(null)} />
        ) : (
          <Button onClick={() => setAdding("new")}>{t("outline.addChapter")}</Button>
        ))}
      <Dialog open={removing !== null} onClose={() => setRemoving(null)} title={t("outline.removeTitle", { name: removing?.title ?? "" })} description={t("outline.removeHint")}>
        <div className="flex flex-wrap gap-2">
          <Button
            look="primary"
            disabled={actions.busy}
            onClick={() => {
              if (removing) actions.remove.mutate(removing.id);
              setRemoving(null);
            }}
          >
            {t("outline.removeYes")}
          </Button>
          <Button onClick={() => setRemoving(null)}>{t("outline.keep")}</Button>
        </div>
      </Dialog>
    </nav>
  );
}
