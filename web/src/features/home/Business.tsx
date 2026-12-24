import { useState } from "react";
import { t } from "@/shared/i18n";
import { Helmet, HelmetRack, type HelmetKind } from "@/shared/ui/art/Helmet";
import { RACK } from "./sample";

const GROUPS = ["ready", "missing", "failed"] as const;
const KINDS: HelmetKind[] = GROUPS.flatMap((kind) => Array<HelmetKind>(RACK[kind]).fill(kind));

export function Business() {
  const [group, setGroup] = useState<HelmetKind | undefined>();
  return (
    <section className="biz" id="doanh-nghiep">
      <div className="wrap">
        <div className="bt">
          <h2 className="title-display">{t("home.biz.title")}</h2>
          <p>{t("home.biz.lead")}</p>
        </div>
        <div className="br" data-show={group}>
          <HelmetRack kinds={KINDS} />
          <div className="groups">
            {GROUPS.map((g) => (
              <button key={g} type="button" aria-pressed={group === g} onClick={() => setGroup(group === g ? undefined : g)}>
                <Helmet kind={g} className="w-8" />
                {t(`home.biz.${g}`, { n: RACK[g] })}
              </button>
            ))}
          </div>
          <p role="status">{t(group ? `home.biz.${group}Text` : "home.biz.all")}</p>
        </div>
        <dl>
          {(["excel", "swap", "report"] as const).map((k) => (
            <div key={k}>
              <dt>{t(`home.biz.${k}`)}</dt>
              <dd>{t(`home.biz.${k}Text`)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
