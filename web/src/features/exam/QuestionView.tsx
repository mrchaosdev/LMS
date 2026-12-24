import { t } from "@/shared/i18n";
import type { Question } from "@/shared/lib/types";
import { TextArea } from "@/shared/ui/TextArea";

type Props = {
  question: Question;
  value: string[];
  disabled: boolean;
  onPick: (optionId: string) => void;
  onWrite: (text: string) => void;
  onLeave: () => void;
};

export function QuestionView({ question, value, disabled, onPick, onWrite, onLeave }: Props) {
  return (
    <fieldset className="min-w-0 bg-paper p-4 md:p-6" disabled={disabled}>
      <legend className="sr-only">{question.prompt.text}</legend>
      <p className="max-w-[70ch] text-question font-bold break-words" aria-hidden="true">
        {question.prompt.text}
      </p>
      <p className="pt-2 pb-3 text-table text-muted">
        {question.kind !== "written" && `${t(question.kind === "single" ? "exam.pickOne" : "exam.pickMany")}. `}
        {t("exam.points", { n: question.points })}
      </p>
      {question.kind === "written" ? (
        <TextArea label={t("exam.write")} rows={10} maxLength={10000} value={value[0] ?? ""} onChange={(e) => onWrite(e.target.value)} onBlur={onLeave} />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {question.options.map((option, i) => (
            <label
              key={option.id}
              className="flex min-h-12 cursor-pointer items-center gap-2 rounded-field border border-control px-2 py-2 md:gap-3 md:px-3 text-lesson has-checked:border-brand has-checked:bg-selected has-checked:ring-2 has-checked:ring-brand"
            >
              <input
                type={question.kind === "single" ? "radio" : "checkbox"}
                name={question.id}
                className="size-5 shrink-0 accent-brand"
                checked={value.includes(option.id)}
                onChange={() => onPick(option.id)}
              />
              <span className="w-5 shrink-0 text-table text-muted" aria-hidden="true">
                {i + 1}
              </span>
              <span className="min-w-0 wrap-anywhere">{option.text}</span>
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}
