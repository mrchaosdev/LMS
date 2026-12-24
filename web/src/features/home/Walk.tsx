import { useState, type ComponentType } from "react";
import { getLang, t } from "@/shared/i18n";
import { buttonClass } from "@/shared/ui/Button";
import { Assessor } from "@/shared/ui/art/Assessor";
import { FactoryScene } from "@/shared/ui/art/FactoryScene";
import { StationAutomotive } from "@/shared/ui/art/StationAutomotive";
import { StationEnergy } from "@/shared/ui/art/StationEnergy";
import { StationEnvironment } from "@/shared/ui/art/StationEnvironment";
import { StationFood } from "@/shared/ui/art/StationFood";
import { StationInfosec } from "@/shared/ui/art/StationInfosec";
import { StationQuality } from "@/shared/ui/art/StationQuality";
import { StationSafety } from "@/shared/ui/art/StationSafety";
import { EVIDENCE } from "./evidence.sample";
import { FIELDS, type FieldId } from "./sample";
import { Station } from "./Station";

const ART: Record<FieldId, ComponentType> = {
  "chat-luong": StationQuality,
  "moi-truong": StationEnvironment,
  "an-toan": StationSafety,
  "nang-luong": StationEnergy,
  "thong-tin": StationInfosec,
  "thuc-pham": StationFood,
  "o-to": StationAutomotive,
};

/** Cảnh mở đầu và bảy trạm. Không có JS thì xếp thành lưới, đủ nội dung. */
export function Walk({ onCourses }: { onCourses: (field: FieldId) => void }) {
  const lang = getLang();
  const [picks, setPicks] = useState<Partial<Record<FieldId, number>>>({});
  const solved = (id: FieldId) => EVIDENCE[id][picks[id] ?? -1]?.proof === true;
  const found = FIELDS.filter((f) => solved(f.id)).length;
  return (
    <section className="walk">
      <div className="track">
        <div className="panel hero">
          <div className="say">
            <h1 className="title-hero">{t("home.title")}</h1>
            <p className="lead">{t("home.lead")}</p>
            <p className="acts">
              <a className={buttonClass("cta", "px-6 py-3")} href="#linh-vuc">
                {t("home.cta")}
              </a>
              <a className={buttonClass("quiet", "px-6 py-3")} href="#lich">
                {t("home.cta2")}
              </a>
            </p>
          </div>
          <FactoryScene />
        </div>
        <div className="rail" id="linh-vuc">
          <h2>{t("home.rail.title")}</h2>
          <p className="tally" role="status">
            {found === FIELDS.length ? t("home.tally.done") : t("home.tally", { n: found, total: FIELDS.length })}
          </p>
          <nav aria-label={t("home.rail.nav")}>
            <ol>
              {FIELDS.map((f) => (
                <li key={f.id}>
                  <a href={`#${f.id}`} className={solved(f.id) ? "got" : undefined}>
                    {f.name[lang]}
                    {solved(f.id) && <span className="sr-only">{t("home.tally.got")}</span>}
                  </a>
                </li>
              ))}
            </ol>
          </nav>
        </div>
        {FIELDS.map((f) => (
          <Station key={f.id} field={f} Art={ART[f.id]} picked={picks[f.id]} onPick={(i) => setPicks((p) => ({ ...p, [f.id]: i }))} onCourses={() => onCourses(f.id)} />
        ))}
      </div>
      <Assessor className="walker" />
    </section>
  );
}
