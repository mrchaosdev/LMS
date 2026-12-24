import { Link } from "react-router";
import { t } from "@/shared/i18n";
import type { Lesson, MyEnrollmentDetail } from "@/shared/lib/types";
import { Meter } from "@/shared/ui/Meter";
import { isExpired, lessonDone, orderedLessons } from "./next";

function Row({ lesson, n, to }: { lesson: Lesson; n: number; to: string | undefined }) {
  const done = lessonDone(lesson);
  return (
    <li className="relative flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-3 py-2 has-[a]:hover:bg-selected">
      <span className={`grid size-9 shrink-0 place-items-center rounded-full font-bold ${done ? "bg-brand text-paper" : "border-2 border-control"}`}>{n}</span>
      <span className="min-w-0 flex-1 basis-40 break-words">
        {to ? (
          <Link to={to} className="font-semibold underline-offset-4 after:absolute after:inset-0 hover:underline">
            {lesson.title}
          </Link>
        ) : (
          <span className="font-semibold">{lesson.title}</span>
        )}
        {!lesson.required && <span className="block text-table text-muted">{t("enr.optional")}</span>}
        {!lesson.scorm && <span className="block text-table text-muted">{t("enr.offweb")}</span>}
      </span>
      <span className={`text-table ${done ? "text-ok" : lesson.status === "failed" ? "font-semibold text-bad" : "text-muted"}`}>
        {t(`lesson.${lesson.status}`)}
      </span>
    </li>
  );
}

export function Lessons({ detail }: { detail: MyEnrollmentDetail }) {
  const lessons = orderedLessons(detail);
  const done = lessons.filter(lessonDone).length;
  const closed = isExpired(detail.expiresAt);
  const chapters = [...new Set(lessons.map((l) => l.chapter))];
  return (
    <section aria-labelledby="lessons">
      <h2 id="lessons" className="text-section">
        {t("enr.lessons")}
      </h2>
      {lessons.length === 0 ? (
        <p className="text-muted">{t("enr.noLessons")}</p>
      ) : (
        <>
          <p className="pb-1 text-table">{t("enr.lessonsDone", { done, total: lessons.length })}</p>
          <Meter value={done} max={lessons.length} className="mb-3" />
          {chapters.map((chapter) => (
            <div key={chapter}>
              <h3 className="pt-3 pb-1 break-words">{chapter}</h3>
              <ol className="bg-paper">
                {lessons
                  .filter((l) => l.chapter === chapter)
                  .map((l) => (
                    <Row key={l.id} lesson={l} n={lessons.indexOf(l) + 1} to={l.scorm && !closed ? `/hoc/${detail.enrollmentId}/bai/${l.id}` : undefined} />
                  ))}
              </ol>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
