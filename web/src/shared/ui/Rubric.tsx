import { useId } from "react";
import { t } from "@/shared/i18n";
import type { RubricItem, Scores } from "@/shared/lib/work";
import { INPUT } from "./Field";

export const maxOf = (rubric: RubricItem[]) => rubric.reduce((sum, r) => sum + r.maxPoints, 0);
export const sumOf = (rubric: RubricItem[], scores: Scores) => rubric.reduce((sum, r) => sum + (scores[r.id] ?? 0), 0);
export const complete = (rubric: RubricItem[], scores: Scores) => rubric.every((r) => scores[r.id] !== undefined);

/** Thang điểm để đọc: chưa chấm thì chỉ có điểm tối đa. */
export function RubricList({ rubric, scores }: { rubric: RubricItem[]; scores?: Scores | null }) {
  return (
    <ul className="border-t-2 border-ink">
      {rubric.map((r) => (
        <li key={r.id} className="flex flex-wrap items-baseline gap-x-4 border-b border-line py-2">
          <span className="min-w-0 flex-1 basis-48 break-words">
            <b className="block">{r.label}</b>
            {r.hint && <span className="text-table text-muted">{r.hint}</span>}
          </span>
          <span className="tabular-nums">
            {scores && scores[r.id] !== undefined ? t("rubric.got", { n: scores[r.id]!, max: r.maxPoints }) : t("rubric.max", { max: r.maxPoints })}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Ô điểm theo từng tiêu chí. Để trống là chưa chấm, khác với 0 điểm. */
export function RubricInputs({ rubric, scores, onChange, disabled }: { rubric: RubricItem[]; scores: Scores; onChange: (scores: Scores) => void; disabled?: boolean }) {
  const id = useId();
  const set = (item: RubricItem, text: string) => {
    const digits = text.replace(/\D/g, "");
    const next = { ...scores };
    if (digits === "") delete next[item.id];
    else next[item.id] = Math.min(item.maxPoints, Number(digits));
    onChange(next);
  };
  return (
    <fieldset disabled={disabled} className="grid min-w-0 grid-cols-[minmax(0,1fr)]">
      <legend className="pb-1 text-section font-bold">{t("rubric.title")}</legend>
      {rubric.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line py-2">
          <label htmlFor={`${id}-${r.id}`} className="min-w-0 flex-1 basis-40 break-words">
            <b className="block">{r.label}</b>
            {r.hint && <span className="text-table text-muted">{r.hint}</span>}
          </label>
          <span className="flex items-center gap-2 tabular-nums">
            <input id={`${id}-${r.id}`} inputMode="numeric" className={`${INPUT} max-w-20`} value={scores[r.id] ?? ""} onChange={(e) => set(r, e.target.value)} />
            {t("rubric.of", { max: r.maxPoints })}
          </span>
        </div>
      ))}
      <p role="status" className="border-t-2 border-ink pt-2 font-bold tabular-nums">
        {t("rubric.total", { n: sumOf(rubric, scores), max: maxOf(rubric) })}
      </p>
    </fieldset>
  );
}
