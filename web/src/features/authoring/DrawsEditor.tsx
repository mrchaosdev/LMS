import { useQuery } from "@tanstack/react-query";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { Select } from "@/shared/ui/Select";

export type DrawRow = { key: string; topic: string; difficulty: number | null; countText: string; pointsText: string; available?: number | undefined };

export const drawOk = (d: DrawRow) => d.topic !== "" && /^\d+$/.test(d.countText) && Number(d.countText) >= 1 && Number(d.countText) <= 200 && Number(d.pointsText) >= 1 && Number(d.pointsText) <= 100;

/** Phần đề rút ngẫu nhiên theo chủ đề và độ khó, mỗi lượt thi một bộ khác nhau. */
export function DrawsEditor({ courseId, rows, editable, onChange }: { courseId: string; rows: DrawRow[]; editable: boolean; onChange: (rows: DrawRow[]) => void }) {
  const bank = useQuery({
    queryKey: ["questions", courseId, "topics"],
    queryFn: ({ signal }) => api<{ topics?: string[] }>(`/courses/${courseId}/questions?pageSize=20`, { signal }),
    enabled: editable,
  });
  const topics = bank.data?.topics ?? [];
  const set = (key: string, patch: Partial<DrawRow>) => onChange(rows.map((r) => (r.key === key ? { ...r, ...patch, available: undefined } : r)));
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-3 border-t-2 border-ink pt-3" aria-label={t("draw.title")}>
      <h3 className="font-bold">{t("draw.title")}</h3>
      <p className="text-table text-muted">{t("draw.hint")}</p>
      {rows.map((r, i) => (
        <fieldset key={r.key} disabled={!editable} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 border-l-4 border-brand pl-3">
          <legend className="sr-only">{t("draw.nth", { n: i + 1 })}</legend>
          <Select label={t("bank.topic")} value={r.topic} onChange={(e) => set(r.key, { topic: e.target.value })} options={[["", t("draw.pickTopic")], ...[...new Set([...topics, ...(r.topic ? [r.topic] : [])])].map((x): [string, string] => [x, x])]} />
          <Select
            label={t("bank.difficulty")}
            value={r.difficulty === null ? "" : String(r.difficulty)}
            onChange={(e) => set(r.key, { difficulty: e.target.value ? Number(e.target.value) : null })}
            options={[["", t("draw.anyLevel")], ...[1, 2, 3, 4, 5].map((n): [string, string] => [String(n), t("bank.level", { n })])]}
          />
          <div className="grid grid-cols-2 items-start gap-2">
            <Field label={t("draw.count")} inputMode="numeric" value={r.countText} onChange={(e) => set(r.key, { countText: e.target.value.replace(/\D/g, "") })} />
            <Field label={t("draw.points")} inputMode="numeric" value={r.pointsText} onChange={(e) => set(r.key, { pointsText: e.target.value.replace(/\D/g, "") })} />
          </div>
          {r.available !== undefined && <p className={`text-table ${r.available < Number(r.countText) ? "font-semibold text-wait" : "text-muted"}`}>{t(r.available < Number(r.countText) ? "draw.short" : "draw.available", { n: r.available })}</p>}
          {editable && (
            <Button className="justify-self-start" aria-label={t("draw.removeNth", { n: i + 1 })} onClick={() => onChange(rows.filter((x) => x.key !== r.key))}>
              {t("block.remove")}
            </Button>
          )}
        </fieldset>
      ))}
      {editable && bank.data && topics.length === 0 && <p>{t("bank.empty")}</p>}
      {editable && rows.length < 20 && topics.length > 0 && (
        <Button className="justify-self-start" onClick={() => onChange([...rows, { key: crypto.randomUUID(), topic: "", difficulty: null, countText: "5", pointsText: "1" }])}>
          {t("draw.add")}
        </Button>
      )}
    </section>
  );
}
