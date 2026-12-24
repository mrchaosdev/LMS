import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { t } from "@/shared/i18n";
import { duration } from "./format";
import type { CourseDetail } from "./types";

const total = (lessons: { minutes: number | null }[]) => lessons.reduce((sum, l) => sum + (l.minutes ?? 0), 0);

export function Outline({ chapters }: { chapters: CourseDetail["chapters"] }) {
  const [open, setOpen] = useState<Set<number>>(() => new Set([0]));
  const lessons = chapters.flatMap((c) => c.lessons);
  const all = open.size === chapters.length;
  const toggle = (i: number, isOpen: boolean) =>
    setOpen((was) => {
      if (was.has(i) === isOpen) return was;
      const next = new Set(was);
      if (isOpen) next.add(i);
      else next.delete(i);
      return next;
    });
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6">
        <p>
          {t("course.outline.sum", { c: chapters.length, n: lessons.length })}
          {total(lessons) > 0 && `, ${duration(total(lessons))}`}
        </p>
        <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => setOpen(all ? new Set() : new Set(chapters.keys()))}>
          {t(all ? "course.outline.close" : "course.outline.open")}
        </button>
      </div>
      <div className="mt-2 border-t-2 border-ink">
        {chapters.map((c, i) => (
          <details key={c.title} open={open.has(i)} onToggle={(e) => toggle(i, e.currentTarget.open)} className="outline-row border-b border-line">
            <summary className="flex min-h-14 items-center gap-3 py-2 hover:bg-surface">
              <ChevronDown className="chev size-5 flex-none" aria-hidden="true" />
              <span className="min-w-0 font-bold">{c.title}</span>
              <span className="ml-auto flex-none text-table text-muted">{t("catalog.lessons", { n: c.lessons.length })}</span>
            </summary>
            <ol className="pb-3">
              {c.lessons.map((l) => (
                <li key={l.title} className="flex gap-4 py-2 pl-8">
                  <span className="min-w-0">
                    {l.title}
                    {!l.required && <span className="text-table text-muted">, {t("course.optional")}</span>}
                  </span>
                  {l.minutes !== null && <span className="ml-auto flex-none text-table text-muted tabular-nums">{duration(l.minutes)}</span>}
                </li>
              ))}
            </ol>
          </details>
        ))}
      </div>
    </>
  );
}
