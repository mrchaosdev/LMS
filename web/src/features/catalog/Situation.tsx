import { useRef, useState } from "react";
import { getLang, t } from "@/shared/i18n";
import { FieldArt } from "./FieldArt";
import { EVIDENCE, QUESTION } from "./situation.sample";
import type { CourseField } from "./types";

/** Học thử: một câu hỏi ở hiện trường, ba thứ gặp ở đó, đúng một thứ là bằng chứng. */
export function Situation({ field }: { field: CourseField }) {
  const lang = getLang();
  const [picked, setPicked] = useState<number>();
  const box = useRef<HTMLDivElement>(null);
  const choices = EVIDENCE[field];
  const choice = picked === undefined ? undefined : choices[picked];
  const pick = (i: number) => {
    setPicked(i);
    if (choices[i]?.proof && window.matchMedia("(prefers-reduced-motion: no-preference)").matches)
      void import("./machine").then(({ machine }) => box.current && machine(box.current).restart());
  };
  return (
    <div ref={box} className="grid overflow-hidden rounded-dialog bg-paper lg:grid-cols-2">
      <FieldArt field={field} level="practitioner" className="aspect-video lg:aspect-auto lg:min-h-96" />
      <div className="p-5 md:p-8">
        <p className="text-question font-bold text-balance" id="tinh-huong">
          {QUESTION[field][lang]}
        </p>
        <div role="group" aria-labelledby="tinh-huong" className="mt-5 grid gap-2">
          {choices.map((c, i) => {
            const on = i === picked;
            return (
              <button
                key={c.label.vi}
                type="button"
                aria-pressed={on}
                onClick={() => pick(i)}
                className={`min-h-12 rounded-field border-2 px-4 py-2 text-left font-semibold transition-colors duration-150 ${on ? (c.proof ? "border-ink bg-ink text-paper" : "border-dashed border-ink bg-paper") : "border-line bg-paper hover:border-ink"}`}
              >
                {c.label[lang]}
              </button>
            );
          })}
        </div>
        <p role="status" className="mt-4 min-h-14">
          {choice ? (
            <>
              <b>{t(choice.proof ? "try.yes" : "try.no")}</b> {choice.why[lang]}
            </>
          ) : (
            t("try.ask")
          )}
        </p>
      </div>
    </div>
  );
}
