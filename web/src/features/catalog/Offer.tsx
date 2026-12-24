import { useState } from "react";
import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { buttonClass } from "@/shared/ui/Button";
import { dates, money } from "./format";
import type { CatalogClass, CourseDetail } from "./types";

export const classLabel = (c: CatalogClass) => (c.kind === "self_paced" ? t("offer.self") : dates(c.startsOn, c.endsOn));
export const classNote = (c: CatalogClass) => (c.kind === "self_paced" ? t("offer.selfNote") : `${c.venue ?? t("catalog.online")}${c.seats === "few" ? `, ${t("catalog.seats.few").toLowerCase()}` : ""}`);

/** Giá, chọn lịch, một nút. Dính theo màn hình khi đọc đề cương. */
export function Offer({ course: c }: { course: CourseDetail }) {
  const free = c.classes.filter((k) => k.seats !== "full");
  const [picked, setPicked] = useState(free[0]?.classId ?? "");
  const base = `/khoa-hoc/${c.slug}/dang-ky`;
  return (
    <div className="grid gap-4 bg-paper py-5 lg:p-6 lg:shadow-float">
      <p>
        <b className="text-question tabular-nums">{money(c.priceVnd)}</b>
        {!!c.priceVnd && <span className="ml-2 text-table whitespace-nowrap text-muted">{t("offer.per")}</span>}
      </p>
      {free.length > 0 ? (
        <fieldset>
          <legend className="mb-2 font-semibold">{t("offer.pick")}</legend>
          <div className="grid gap-2">
            {free.slice(0, 3).map((k) => (
              <label key={k.classId} className="flex cursor-pointer gap-3 rounded-field border border-control px-3 py-2 has-checked:border-ink has-checked:bg-selected">
                <input type="radio" name="lop" className="mt-1 size-5 flex-none accent-brand" checked={picked === k.classId} onChange={() => setPicked(k.classId)} />
                <span>
                  <b className="block tabular-nums">{classLabel(k)}</b>
                  <span className="text-table">{classNote(k)}</span>
                </span>
              </label>
            ))}
          </div>
          {free.length > 3 && (
            <a href="#lich" className="inline-flex min-h-11 items-center underline underline-offset-4">
              {t("offer.more", { n: free.length - 3 })}
            </a>
          )}
        </fieldset>
      ) : (
        <p>{t("offer.noDate")}</p>
      )}
      <Link to={picked ? `${base}?lop=${picked}` : base} className={buttonClass("cta", "min-h-12 text-lesson")}>
        {t(picked ? "offer.go" : "offer.wait")}
      </Link>
      <Link to={`${base}?cho=cong-ty`} className="inline-flex min-h-11 items-center justify-center font-semibold underline underline-offset-4">
        {t("offer.company")}
      </Link>
      <p className="text-table text-muted">{t("offer.note")}</p>
    </div>
  );
}
