import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { buttonClass } from "@/shared/ui/Button";
import { dates, keep, weekday } from "./format";
import type { CatalogClass } from "./types";

const SEAT = { open: "text-ok", few: "text-wait", full: "text-muted" } as const;

/** Mỗi lớp một dòng: ngày nào, học gì, ở đâu, còn chỗ không, đăng ký. */
export function ClassRows({ rows, showCourse = true }: { rows: CatalogClass[]; showCourse?: boolean }) {
  return (
    <ul className="border-t-2 border-ink">
      {rows.map((c) => (
        <li key={c.classId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 border-b border-line py-4 md:grid-cols-[220px_minmax(0,1fr)_130px_auto]">
          <p className="max-md:col-span-2">
            <b className="block text-lesson tabular-nums">{dates(c.startsOn, c.endsOn)}</b>
            <span className="text-table text-muted">{t("catalog.startsOn", { weekday: weekday(c.startsOn) })}</span>
          </p>
          <p className="max-md:col-span-2 max-md:row-start-2">
            {showCourse && (
              <Link to={`/khoa-hoc/${c.courseSlug}`} className="block font-semibold underline-offset-4 hover:underline">
                {keep(c.courseTitle)}
              </Link>
            )}
            <span className={showCourse ? "text-table text-muted" : ""}>{c.venue ?? t("catalog.online")}</span>
          </p>
          <p className={`text-table font-semibold max-md:row-start-3 ${SEAT[c.seats]}`}>{t(`catalog.seats.${c.seats}`)}</p>
          <Link
            to={`/khoa-hoc/${c.courseSlug}/dang-ky${c.seats === "full" ? "" : `?lop=${c.classId}`}`}
            aria-label={t("catalog.registerFor", { course: c.courseTitle, date: dates(c.startsOn, c.endsOn) })}
            className={buttonClass("quiet", "max-md:row-span-1 max-md:row-start-3 max-md:col-start-2")}
          >
            {t(c.seats === "full" ? "catalog.askNext" : "catalog.register")}
          </Link>
        </li>
      ))}
    </ul>
  );
}
