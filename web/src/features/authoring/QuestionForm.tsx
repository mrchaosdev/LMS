import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useId, useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { Field, INPUT } from "@/shared/ui/Field";
import { Select } from "@/shared/ui/Select";
import { TextArea } from "@/shared/ui/TextArea";
import type { BankQuestion, QuestionInput } from "./types";

export const KINDS = ["single", "multiple", "written"] as const;
const option = () => ({ id: crypto.randomUUID(), text: "" });
const BLANK: QuestionInput = { kind: "single", topic: "", difficulty: 2, text: "", options: [option(), option()], answer: [], explanation: "" };

const inputOf = (q: BankQuestion): QuestionInput => ({ kind: q.kind, topic: q.topic, difficulty: q.difficulty, text: q.text, options: q.options, answer: q.answer, explanation: q.explanation });

/** Lý do chưa lưu được, nói trước khi gửi. */
function missing(q: QuestionInput) {
  if (!q.text.trim()) return "bank.need.text";
  if (!q.topic.trim()) return "bank.need.topic";
  if (q.kind === "written") return null;
  if (q.options.length < 2 || q.options.some((o) => !o.text.trim())) return "bank.need.options";
  if (q.answer.length === 0) return "bank.need.answer";
  return null;
}

type Props = { courseId: string; question: BankQuestion | null; topics: string[]; onClose: () => void };

/** Thêm hoặc sửa một câu. Câu đã khóa thì chỉ chép thành câu mới. */
export function QuestionForm({ courseId, question, topics, onClose }: Props) {
  const client = useQueryClient();
  const name = useId();
  const [data, setData] = useState<QuestionInput>(question ? inputOf(question) : BLANK);
  const [copying, setCopying] = useState(false);
  const [locked, setLocked] = useState(question?.locked === true);
  const set = (patch: Partial<QuestionInput>) => setData((now) => ({ ...now, ...patch }));
  const asNew = !question || copying;
  const disabled = locked && !copying;
  const save = useMutation({
    mutationFn: () => {
      const body = { ...data, ...(data.kind === "written" ? { options: [], answer: [] } : {}) };
      return asNew
        ? api(`/courses/${courseId}/questions`, { method: "POST", body })
        : api(`/questions/${question.id}`, { method: "PUT", body: { ...body, rowVersion: question.rowVersion } });
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["questions", courseId] });
      onClose();
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === "question_locked") setLocked(true);
    },
  });
  const need = missing(data);
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!need && !disabled && !save.isPending) save.mutate();
  };
  const setKind = (kind: QuestionInput["kind"]) =>
    set({ kind, answer: kind === "single" ? data.answer.slice(0, 1) : data.answer, ...(kind !== "written" && data.options.length < 2 ? { options: [option(), option()] } : {}) });
  const mark = (id: string, on: boolean) => set({ answer: data.kind === "single" ? [id] : on ? [...data.answer, id] : data.answer.filter((x) => x !== id) });
  const fields = save.error instanceof ApiError ? save.error.fields : {};

  return (
    <form className="grid grid-cols-[minmax(0,1fr)] gap-3" onSubmit={send}>
      {disabled && (
        <div role="status" className="grid gap-2 border-l-8 border-signal bg-surface p-3">
          <p>{t("bank.locked")}</p>
          <Button look="primary" className="justify-self-start" onClick={() => setCopying(true)}>
            {t("bank.copy")}
          </Button>
        </div>
      )}
      {copying && <p role="status">{t("bank.copying")}</p>}
      <fieldset disabled={disabled} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
        <Select label={t("bank.kind")} value={data.kind} onChange={(e) => setKind(e.target.value as QuestionInput["kind"])} options={KINDS.map((k): [string, string] => [k, t(`bank.kind.${k}`)])} />
        <TextArea label={t("bank.text")} rows={3} maxLength={5000} value={data.text} error={fields.text} onChange={(e) => set({ text: e.target.value })} />
        <Field label={t("bank.topic")} hint={t("bank.topicHint")} maxLength={100} list={`${name}-topics`} value={data.topic} error={fields.topic} onChange={(e) => set({ topic: e.target.value })} />
        <datalist id={`${name}-topics`}>
          {topics.map((topic) => (
            <option key={topic} value={topic} />
          ))}
        </datalist>
        <Select label={t("bank.difficulty")} value={data.difficulty} onChange={(e) => set({ difficulty: Number(e.target.value) })} options={[1, 2, 3, 4, 5].map((n): [string, string] => [String(n), t("bank.level", { n })])} />
        {data.kind !== "written" && (
          <fieldset className="grid gap-2">
            <legend className="mb-1 font-semibold">{t("quiz.options")}</legend>
            {data.options.map((o, i) => (
              <div key={o.id} className="flex flex-wrap items-center gap-2 border-l-4 border-line pl-2">
                <input aria-label={t("quiz.option", { n: i + 1 })} placeholder={t("quiz.option", { n: i + 1 })} className={`${INPUT} basis-full sm:flex-1 sm:basis-48`} maxLength={1000} value={o.text} onChange={(e) => set({ options: data.options.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)) })} />
                <label className="mr-auto flex min-h-11 items-center gap-2 sm:mr-0">
                  <input type={data.kind === "multiple" ? "checkbox" : "radio"} name={name} className="size-5 accent-brand" checked={data.answer.includes(o.id)} onChange={(e) => mark(o.id, e.target.checked)} />
                  {t("quiz.correct")}
                </label>
                <button type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-field border border-control hover:bg-selected" aria-label={t("quiz.remove", { n: i + 1 })} onClick={() => set({ options: data.options.filter((x) => x.id !== o.id), answer: data.answer.filter((x) => x !== o.id) })}>
                  <Trash2 className="size-5" aria-hidden="true" />
                </button>
              </div>
            ))}
            {data.options.length < 10 && (
              <Button className="justify-self-start" onClick={() => set({ options: [...data.options, option()] })}>
                {t("quiz.add")}
              </Button>
            )}
          </fieldset>
        )}
        <TextArea label={t("quiz.explanation")} rows={2} maxLength={2000} value={data.explanation} onChange={(e) => set({ explanation: e.target.value })} />
      </fieldset>
      {save.error && !locked && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(save.error)}
        </p>
      )}
      {need && !disabled && <p className="text-table text-muted">{t(need)}</p>}
      <div className="flex flex-wrap gap-2">
        {!disabled && (
          <Button type="submit" look="primary" disabled={Boolean(need) || save.isPending}>
            {t(asNew ? "bank.create" : "bank.save")}
          </Button>
        )}
        <Button onClick={onClose}>{t("common.close")}</Button>
      </div>
    </form>
  );
}
