import { ChevronDown } from "lucide-react";
import { t } from "@/shared/i18n";

const ITEMS = ["pay", "online", "fail", "miss", "check", "team"] as const;

export function Faq() {
  return (
    <section className="mx-auto grid max-w-[1328px] gap-x-12 gap-y-6 px-4 py-14 lg:grid-cols-[1fr_2fr] lg:px-14">
      <h2 className="title-page">{t("faq.title")}</h2>
      <div className="border-t-2 border-ink">
        {ITEMS.map((k) => (
          <details key={k} className="outline-row border-b border-line">
            <summary className="flex min-h-14 items-center gap-3 py-2 text-lesson font-semibold">
              {t(`faq.${k}`)}
              <ChevronDown className="chev ml-auto size-5 flex-none" aria-hidden="true" />
            </summary>
            <p className="max-w-[65ch] pb-5">{t(`faq.${k}.a`)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
