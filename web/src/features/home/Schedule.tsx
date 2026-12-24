import { useState } from "react";
import { getLang, t } from "@/shared/i18n";
import { FIELDS, SCHEDULE, type FieldId } from "./sample";

const day = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
const PLACES = [...new Map(SCHEDULE.map((s) => [s.place.vi, s.place])).values()];

type Props = { field: FieldId | ""; onField: (field: FieldId | "") => void };

export function Schedule({ field, onField }: Props) {
  const lang = getLang();
  const [place, setPlace] = useState("");
  const weekday = new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: "UTC" });
  const rows = SCHEDULE.filter((s) => (!field || s.field === field) && (!place || s.place.vi === place));
  return (
    <section className="sched" id="lich">
      <div className="wrap">
        <div className="sh">
          <h2 className="title-display">{t("home.schedule.title")}</h2>
          <p>{t("home.schedule.note")}</p>
        </div>
        <div className="filters">
          <label>
            {t("home.filter.field")}
            <select value={field} onChange={(e) => onField(e.target.value as FieldId | "")}>
              <option value="">{t("home.filter.all")}</option>
              {FIELDS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name[lang]}
                </option>
              ))}
            </select>
          </label>
          <div role="group" aria-label={t("home.filter.place")} className="places">
            {[{ vi: "", en: "" }, ...PLACES].map((p) => (
              <button key={p.vi} type="button" aria-pressed={place === p.vi} onClick={() => setPlace(p.vi)}>
                {p[lang] || t("home.filter.all")}
              </button>
            ))}
          </div>
          <p role="status">{t("home.filter.count", { n: rows.length })}</p>
        </div>
        {rows.length === 0 && (
          <div className="none">
            <p>{t("home.filter.none")}</p>
            <button
              type="button"
              onClick={() => {
                onField("");
                setPlace("");
              }}
            >
              {t("home.filter.reset")}
            </button>
          </div>
        )}
        <ol>
          {rows.map((s) => (
            <li key={s.start} className={s.seat}>
              <time dateTime={s.start}>
                <b>{day(s.start)}</b>
                <span>{t("home.schedule.to", { weekday: weekday.format(new Date(s.start)), end: day(s.end) })}</span>
              </time>
              <div>
                <h3>{s.course.name[lang]}</h3>
                <p>{t("home.schedule.place", { place: s.place[lang], n: s.course.days })}</p>
              </div>
              <span className="seat">{t(`home.seat.${s.seat}`)}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
