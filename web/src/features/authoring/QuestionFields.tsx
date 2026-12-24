import { Trash2 } from "lucide-react";
import { useId } from "react";
import { t } from "@/shared/i18n";
import type { QuizBlock, ScenarioBlock } from "@/shared/lesson/types";
import { Button } from "@/shared/ui/Button";
import { Field, INPUT } from "@/shared/ui/Field";
import { TextArea } from "@/shared/ui/TextArea";

const CHECK = "flex min-h-11 items-center gap-3";
const REMOVE = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-field border border-control hover:bg-selected";

export function QuizFields({ data, onChange }: { data: QuizBlock["data"]; onChange: (data: QuizBlock["data"]) => void }) {
  const name = useId();
  const set = (patch: Partial<QuizBlock["data"]>) => onChange({ ...data, ...patch });
  const option = (id: string, patch: Partial<QuizBlock["data"]["options"][number]>) => set({ options: data.options.map((o) => (o.id === id ? { ...o, ...patch } : o)) });
  const mark = (id: string, correct: boolean) => set({ options: data.options.map((o) => ({ ...o, correct: o.id === id ? correct : data.multiple && o.correct === true })) });
  const setMultiple = (multiple: boolean) => {
    const first = data.options.find((o) => o.correct)?.id;
    set({ multiple, options: multiple ? data.options : data.options.map((o) => ({ ...o, correct: o.id === first })) });
  };
  return (
    <div className="grid gap-3">
      <TextArea label={t("quiz.prompt")} rows={2} maxLength={2000} value={data.prompt} onChange={(e) => set({ prompt: e.target.value })} />
      <label className={CHECK}>
        <input type="checkbox" className="size-5 accent-brand" checked={data.multiple} onChange={(e) => setMultiple(e.target.checked)} />
        {t("quiz.multiple")}
      </label>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-semibold">{t("quiz.options")}</legend>
        {data.options.map((o, i) => (
          <div key={o.id} className="flex flex-wrap items-center gap-2 border-l-4 border-line pl-2">
            <input aria-label={t("quiz.option", { n: i + 1 })} placeholder={t("quiz.option", { n: i + 1 })} className={`${INPUT} basis-full sm:flex-1 sm:basis-48`} maxLength={500} value={o.text} onChange={(e) => option(o.id, { text: e.target.value })} />
            <label className={`${CHECK} mr-auto sm:mr-0`}>
              <input type={data.multiple ? "checkbox" : "radio"} name={name} className="size-5 accent-brand" checked={o.correct === true} onChange={(e) => mark(o.id, e.target.checked)} />
              {t("quiz.correct")}
            </label>
            <button type="button" className={REMOVE} aria-label={t("quiz.remove", { n: i + 1 })} title={t("quiz.remove", { n: i + 1 })} onClick={() => set({ options: data.options.filter((x) => x.id !== o.id) })}>
              <Trash2 className="size-5" aria-hidden="true" />
            </button>
          </div>
        ))}
        {data.options.length < 10 && (
          <Button className="justify-self-start" onClick={() => set({ options: [...data.options, { id: crypto.randomUUID(), text: "", correct: false }] })}>
            {t("quiz.add")}
          </Button>
        )}
      </fieldset>
      <TextArea label={t("quiz.explanation")} hint={t("quiz.explanationHint")} rows={2} maxLength={2000} value={data.explanation ?? ""} onChange={(e) => set({ explanation: e.target.value })} />
      <label className={CHECK}>
        <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={data.mustPass} onChange={(e) => set({ mustPass: e.target.checked })} />
        {t("quiz.mustPass")}
      </label>
    </div>
  );
}

export function ScenarioFields({ data, onChange }: { data: ScenarioBlock["data"]; onChange: (data: ScenarioBlock["data"]) => void }) {
  const name = useId();
  const set = (patch: Partial<ScenarioBlock["data"]>) => onChange({ ...data, ...patch });
  const choice = (id: string, patch: Partial<ScenarioBlock["data"]["choices"][number]>) => set({ choices: data.choices.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  return (
    <div className="grid gap-3">
      <TextArea label={t("scenario.situation")} hint={t("scenario.situationHint")} maxLength={5000} value={data.situation} onChange={(e) => set({ situation: e.target.value })} />
      <Field label={t("scenario.question")} maxLength={1000} value={data.question} onChange={(e) => set({ question: e.target.value })} />
      {data.choices.map((c, i) => (
        <fieldset key={c.id} className="grid min-w-0 gap-2 border-l-4 border-line pl-3">
          <legend className="font-semibold">{t("scenario.choice", { n: i + 1 })}</legend>
          <Field label={t("scenario.text")} maxLength={500} value={c.text} onChange={(e) => choice(c.id, { text: e.target.value })} />
          <TextArea label={t("scenario.feedback")} rows={2} maxLength={1000} value={c.feedback ?? ""} onChange={(e) => choice(c.id, { feedback: e.target.value })} />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className={CHECK}>
              <input type="radio" name={name} className="size-5 accent-brand" checked={c.best === true} onChange={() => set({ choices: data.choices.map((x) => ({ ...x, best: x.id === c.id })) })} />
              {t("scenario.best")}
            </label>
            <Button onClick={() => set({ choices: data.choices.filter((x) => x.id !== c.id) })}>{t("scenario.remove", { n: i + 1 })}</Button>
          </div>
        </fieldset>
      ))}
      {data.choices.length < 6 && (
        <Button className="justify-self-start" onClick={() => set({ choices: [...data.choices, { id: crypto.randomUUID(), text: "", feedback: "", best: false }] })}>
          {t("scenario.add")}
        </Button>
      )}
    </div>
  );
}
