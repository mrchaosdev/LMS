import { t } from "@/shared/i18n";
import type { RubricItem } from "@/shared/lib/work";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";

export type RubricRow = RubricItem & { pointsText: string };

export function RubricEditor({ rows, editable, onChange }: { rows: RubricRow[]; editable: boolean; onChange: (rows: RubricRow[]) => void }) {
  const set = (id: string, patch: Partial<RubricRow>) => onChange(rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const move = (i: number, by: number) => {
    const next = [...rows];
    const [row] = next.splice(i, 1);
    next.splice(i + by, 0, row!);
    onChange(next);
  };
  const total = rows.reduce((sum, r) => sum + (Number(r.pointsText) || 0), 0);
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-3" aria-label={t("rubric.title")}>
      <h3 className="font-bold">
        {t("rubric.title")}. {t("rubric.max", { max: total })}
      </h3>
      {rows.length === 0 && <p className="text-muted">{t("asg.noRubric")}</p>}
      {rows.map((r, i) => (
        <fieldset key={r.id} disabled={!editable} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 border-l-4 border-brand pl-3">
          <legend className="sr-only">{t("asg.nth", { n: i + 1 })}</legend>
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-2 sm:grid-cols-[minmax(0,1fr)_120px]">
            <Field label={t("asg.criterion", { n: i + 1 })} maxLength={200} value={r.label} onChange={(e) => set(r.id, { label: e.target.value })} />
            <Field label={t("asg.points")} inputMode="numeric" value={r.pointsText} onChange={(e) => set(r.id, { pointsText: e.target.value.replace(/\D/g, "") })} />
          </div>
          <Field label={t("asg.hint")} maxLength={1000} value={r.hint} onChange={(e) => set(r.id, { hint: e.target.value })} />
          {editable && (
            <div className="flex flex-wrap gap-2">
              <Button disabled={i === 0} aria-label={t("crit2.up", { n: i + 1 })} onClick={() => move(i, -1)}>
                {t("block.up")}
              </Button>
              <Button disabled={i === rows.length - 1} aria-label={t("crit2.down", { n: i + 1 })} onClick={() => move(i, 1)}>
                {t("block.down")}
              </Button>
              <Button aria-label={t("crit2.remove", { n: i + 1 })} onClick={() => onChange(rows.filter((x) => x.id !== r.id))}>
                {t("block.remove")}
              </Button>
            </div>
          )}
        </fieldset>
      ))}
      {editable && rows.length < 20 && (
        <Button className="justify-self-start" onClick={() => onChange([...rows, { id: crypto.randomUUID(), label: "", hint: "", maxPoints: 10, pointsText: "10" }])}>
          {t("asg.addCriterion")}
        </Button>
      )}
    </section>
  );
}
