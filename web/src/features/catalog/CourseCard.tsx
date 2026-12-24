import { useRef } from "react";
import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { dates, keep, money } from "./format";
import { FieldArt } from "./FieldArt";
import type { CourseCardData } from "./types";

/** Máy trên bìa chạy một lần khi trỏ vào. GSAP chỉ tải lúc đó. */
function play(card: HTMLElement | null) {
  if (!card || !window.matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) return;
  void import("./machine").then(({ machine }) => machine(card).restart());
}

export function CourseCard({ course, heading: Heading = "h3" }: { course: CourseCardData; heading?: "h2" | "h3" }) {
  const card = useRef<HTMLElement>(null);
  const { next } = course;
  return (
    <article ref={card} onMouseEnter={() => play(card.current)} className="group relative flex h-full flex-col">
      <FieldArt field={course.field} level={course.level} className="aspect-video rounded-field" />
      <p className="mt-3 text-table text-muted">
        {t(`catalog.field.${course.field}`)}, {t(`catalog.level.${course.level}`).toLowerCase()}
      </p>
      <Heading className="mt-1 text-lesson font-bold text-balance">
        <Link to={`/khoa-hoc/${course.slug}`} className="decoration-2 underline-offset-4 group-hover:underline after:absolute after:inset-0">
          {keep(course.title)}
        </Link>
      </Heading>
      <p className="mt-1 text-table">
        {t("catalog.hours", { h: course.hours })}, {t("catalog.lessons", { n: course.lessons })}
        {course.learners >= 10 && `, ${t("catalog.learners", { n: course.learners })}`}
      </p>
      <div className="mt-auto pt-2">
        <p className="text-table">
          {next ? (
            <>
              {t("catalog.next")} <b>{dates(next.startsOn, next.endsOn)}</b>
              {next.seats === "few" && <b className="ml-2 text-bad">{t("catalog.seats.few")}</b>}
            </>
          ) : course.modes.includes("self_paced") ? (
            <b>{t("catalog.anytime")}</b>
          ) : (
            t("catalog.noDate")
          )}
        </p>
        <p className="mt-1 text-section font-bold tabular-nums">{money(course.priceVnd)}</p>
      </div>
    </article>
  );
}

export function CourseCardSkeleton() {
  return (
    <div aria-hidden="true" className="grid content-start gap-3">
      <div className="aspect-video rounded-field bg-selected" />
      <div className="h-4 w-1/2 rounded-field bg-selected" />
      <div className="h-6 rounded-field bg-selected" />
      <div className="h-4 w-2/3 rounded-field bg-selected" />
    </div>
  );
}
