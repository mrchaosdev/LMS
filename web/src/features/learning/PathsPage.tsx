import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import { buttonClass } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { Meter } from "@/shared/ui/Meter";
import { StatusTag } from "@/shared/ui/StatusTag";

type PathCourse = { courseId: string; title: string; slug: string | null; required: boolean; state: "passed" | "studying" | "ready" | "locked"; enrollmentId: string | null; missing: string[] };
type MyPath = { id: string; title: string; summary: string; dueOn: string | null; state: "behind" | "active" | "done"; courses: PathCourse[] };

const TONE = { behind: "bad", active: "wait", done: "ok" } as const;
/** Trạm của lộ trình: đặc là đã đạt, viền cam là đang học, nét đứt là còn khóa. */
const STOP = { passed: "bg-brand text-paper", studying: "border-4 border-safety", ready: "border-2 border-control", locked: "border-2 border-dashed border-control text-muted" } as const;

function Course({ course, n, last }: { course: PathCourse; n: number; last: boolean }) {
  return (
    <li className="grid gap-x-3 @[12rem]:grid-cols-[auto_minmax(0,1fr)]">
      <div className="hidden grid-rows-[auto_1fr] justify-items-center @[12rem]:grid">
        <span className={`grid size-9 place-items-center rounded-full font-bold ${STOP[course.state]}`}>{n}</span>
        {!last && <span className="w-1 bg-line" aria-hidden="true" />}
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3 pb-5">
        <div className="min-w-0 flex-1 basis-48">
          <h3 className="break-words">{course.title}</h3>
          <p className="text-table">
            {t(`path.course.${course.state}`)}
            {!course.required && `. ${t("enr.optional")}`}
          </p>
          {course.missing.length > 0 && <p className="text-table font-semibold text-wait">{t("path.needs", { list: course.missing.join(", ") })}</p>}
        </div>
        {course.enrollmentId ? (
          <Link to={`/hoc/${course.enrollmentId}`} className={buttonClass(course.state === "studying" ? "primary" : "quiet")}>
            {t(course.state === "studying" ? "path.continue" : "path.open")}
          </Link>
        ) : (
          course.state === "ready" &&
          course.slug && (
            <Link to={`/khoa-hoc/${course.slug}`} className={buttonClass("primary")}>
              {t("path.join")}
            </Link>
          )
        )}
      </div>
    </li>
  );
}

export function PathsPage() {
  const query = useQuery({ queryKey: ["paths"], queryFn: ({ signal }) => api<MyPath[]>("/me/paths", { signal }) });
  if (!query.data) return query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading />;
  if (query.data.length === 0) return <EmptyState title={t("path.empty")} hint={t("path.emptyHint")} />;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {query.data.map((path) => {
        const required = path.courses.filter((c) => c.required);
        const done = required.filter((c) => c.state === "passed").length;
        return (
          <section key={path.id} aria-labelledby={path.id} className="grid grid-cols-[minmax(0,1fr)] gap-4 bg-paper p-4 md:p-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-8">
            <div className="grid content-start gap-2">
              <h2 id={path.id} className="text-question break-words">
                {path.title}
              </h2>
              <p className="flex flex-wrap items-center gap-2">
                <StatusTag tone={TONE[path.state]}>{t(`path.state.${path.state}`)}</StatusTag>
                {path.dueOn && <span>{t("path.due", { date: formatDate(path.dueOn) })}</span>}
              </p>
              {path.summary && <p className="break-words whitespace-pre-line text-muted">{path.summary}</p>}
              <Meter value={done} max={required.length} />
              <p className="text-table">{t("path.progress", { done, total: required.length })}</p>
            </div>
            <ol className="@container">
              {path.courses.map((course, i) => (
                <Course key={course.courseId} course={course} n={i + 1} last={i === path.courses.length - 1} />
              ))}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
