import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router";
import { t } from "@/shared/i18n";
import { api, ApiError } from "@/shared/lib/api";
import { CriterionIcon } from "@/shared/ui/art/CriterionIcon";
import { buttonClass } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { ClassRows } from "./ClassRows";
import { CourseCard } from "./CourseCard";
import { FieldArt } from "./FieldArt";
import { keep, useTitle } from "./format";
import { Offer } from "./Offer";
import { Outline } from "./Outline";
import { Situation } from "./Situation";
import type { CourseDetail } from "./types";

const ICON = { lessons: "lessons", attendance: "attendance", practical: "practice", exam: "exam", manual: "profile", assignment: "assignment" } as const;

export const useCourse = (slug: string) =>
  useQuery({
    queryKey: ["catalog", "course", slug],
    queryFn: ({ signal }) => api<CourseDetail>(`/catalog/courses/${encodeURIComponent(slug)}`, { signal }),
    enabled: slug !== "",
  });

export function CourseMissing() {
  return (
    <div className="mx-auto grid max-w-3xl justify-items-start gap-3 px-4 py-16">
      <h1 className="title-page">{t("course.gone")}</h1>
      <p>{t("course.goneHint")}</p>
      <Link to="/khoa-hoc" className={buttonClass("primary")}>
        {t("catalog.seeAll")}
      </Link>
    </div>
  );
}

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6">
      <h2 className="mb-4 text-question font-bold">{title}</h2>
      {children}
    </section>
  );
}

const Bullets = ({ items }: { items: string[] }) => (
  <ul className="grid list-disc gap-2 pl-5">
    {items.map((x) => (
      <li key={x}>{x}</li>
    ))}
  </ul>
);

export function CoursePage() {
  const { slug = "" } = useParams();
  const { data: c, error, refetch } = useCourse(slug);
  useTitle(c?.title);
  if (error instanceof ApiError && error.status === 404) return <CourseMissing />;
  if (!c)
    return (
      <div className="mx-auto max-w-[1328px] px-4 py-10 lg:px-14">{error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Loading rows={8} />}</div>
    );
  const dated = c.classes.filter((k) => k.kind === "scheduled");
  return (
    <>
      <div className="bg-brand text-paper">
        <div className="mx-auto grid max-w-[1328px] gap-x-12 px-4 py-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:px-14 lg:py-12">
          <div>
            <nav aria-label={t("course.path")} className="text-table">
              <Link to="/khoa-hoc" className="inline-flex min-h-11 items-center underline underline-offset-4">
                {t("catalog.title")}
              </Link>
              <span aria-hidden="true"> / </span>
              <Link to={`/khoa-hoc?field=${c.field}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
                {t(`catalog.field.${c.field}`)}
              </Link>
            </nav>
            <h1 className="title-display mt-2 text-balance">{keep(c.title)}</h1>
            <p className="mt-4 max-w-[60ch] text-lesson">{c.summary}</p>
            <p className="mt-5 flex flex-wrap gap-x-6 gap-y-1 font-semibold">
              <span>{t(`catalog.level.${c.level}`)}</span>
              <span>{t("catalog.hours", { h: c.hours })}</span>
              {c.learners >= 10 && <span>{t("catalog.learners", { n: c.learners })}</span>}
              <span>{c.validityMonths ? t("course.valid", { n: c.validityMonths }) : t("course.validAlways")}</span>
            </p>
          </div>
        </div>
      </div>
      <div className="mx-auto grid max-w-[1328px] gap-x-12 gap-y-10 px-4 pb-16 lg:grid-cols-[minmax(0,1fr)_360px] lg:px-14">
        <aside className="lg:order-2 lg:-mt-52">
          <div className="lg:sticky lg:top-6">
            <FieldArt field={c.field} level={c.level} className="aspect-video max-lg:hidden" />
            <Offer course={c} />
          </div>
        </aside>
        <div className="grid min-w-0 gap-14 lg:pt-12">
          <Part id="ket-qua" title={t("course.outcomes")}>
            <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
              {c.outcomes.map((x) => (
                <li key={x} className="flex gap-3">
                  <Check className="mt-0.5 size-5 flex-none text-ok" aria-hidden="true" />
                  {x}
                </li>
              ))}
            </ul>
          </Part>
          <Part id="de-cuong" title={t("course.outline")}>
            <Outline chapters={c.chapters} />
          </Part>
          <Part id="hoc-thu" title={t("course.try")}>
            <div className="border border-line rounded-dialog">
              <Situation key={c.field} field={c.field} />
            </div>
          </Part>
          <Part id="chung-chi" title={t("course.cert")}>
            <p className="max-w-[65ch]">{t("course.certLead")}</p>
            <ol className="mt-4 border-t border-line">
              {c.requirements.map((r) => (
                <li key={r.label} className="flex items-center gap-4 border-b border-line py-3">
                  <CriterionIcon kind={ICON[r.kind]} className="size-10 flex-none" />
                  <span>
                    <b className="block">{r.label}</b>
                    {r.kind === "exam" && c.exam && (
                      <span className="text-table text-muted">{t("course.exam", { m: c.exam.durationMinutes, p: c.exam.passPercent, n: c.exam.maxAttempts })}</span>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          </Part>
          {dated.length > 0 && (
            <Part id="lich" title={t("schedule.title")}>
              <ClassRows rows={dated} showCourse={false} />
            </Part>
          )}
          <div className="grid gap-10 md:grid-cols-2">
            <Part id="danh-cho" title={t("course.audience")}>
              <Bullets items={c.audience} />
            </Part>
            <Part id="can-co" title={t("course.before")}>
              {c.prerequisites.length ? <Bullets items={c.prerequisites} /> : <p>{t("course.beforeNone")}</p>}
            </Part>
          </div>
          {c.instructors.length > 0 && (
            <Part id="giang-vien" title={t("course.teachers")}>
              <ul className="grid gap-6">
                {c.instructors.map((p) => (
                  <li key={p.fullName} className="border-l-8 border-signal pl-5">
                    <p className="text-section font-bold">{p.fullName}</p>
                    <p className="text-muted">{p.headline}</p>
                    <p className="mt-2 max-w-[65ch]">{p.bio}</p>
                  </li>
                ))}
              </ul>
            </Part>
          )}
        </div>
      </div>
      {c.related.length > 0 && (
        <section className="bg-surface py-12">
          <div className="mx-auto max-w-[1328px] px-4 lg:px-14">
            <h2 className="mb-6 text-question font-bold">{t("course.related")}</h2>
            <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {c.related.map((r) => (
                <li key={r.slug}>
                  <CourseCard course={r} />
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
    </>
  );
}
