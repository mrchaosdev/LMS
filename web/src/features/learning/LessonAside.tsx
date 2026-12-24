import { Link } from "react-router";
import { t } from "@/shared/i18n";
import type { Lesson } from "@/shared/lib/types";
import { lessonDone } from "./next";

/** Danh sách bài bên cạnh bài đang học. */
export function LessonAside({ lessons, current, home }: { lessons: Lesson[]; current: string; home: string }) {
  const chapters = [...new Set(lessons.map((l) => l.chapter))];
  return (
    <nav aria-label={t("enr.lessons")} className="text-body">
      {chapters.map((chapter) => (
        <div key={chapter}>
          <h2 className="px-3 pt-3 pb-1 font-bold break-words">{chapter}</h2>
          <ol>
            {lessons
              .filter((l) => l.chapter === chapter)
              .map((l) => (
                <li key={l.id}>
                  <Link to={`${home}/bai/${l.id}`} aria-current={l.id === current ? "page" : undefined} className="flex min-h-11 items-center gap-3 border-l-8 border-transparent px-2 py-2 hover:bg-selected aria-[current=page]:border-brand aria-[current=page]:bg-selected aria-[current=page]:font-semibold">
                    <span className={`grid size-7 shrink-0 place-items-center rounded-full text-table ${lessonDone(l) ? "bg-brand text-paper" : "border-2 border-control"}`}>{lessons.indexOf(l) + 1}</span>
                    <span className="min-w-0 break-words">
                      {l.title}
                      <span className="sr-only">. {t(`lesson.${l.status}`)}</span>
                    </span>
                  </Link>
                </li>
              ))}
          </ol>
        </div>
      ))}
    </nav>
  );
}
