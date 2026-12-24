import { t } from "@/shared/i18n";
import type { Question } from "@/shared/lib/types";

type Props = {
  questions: Question[];
  current: number;
  flags: ReadonlySet<string>;
  answered: (id: string) => boolean;
  onGo: (index: number) => void;
};

export function QuestionMap({ questions, current, flags, answered, onGo }: Props) {
  return (
    <nav aria-label={t("exam.map")} className="grid gap-2">
      <ol className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-1">
        {questions.map((q, i) => {
          const done = answered(q.id);
          const flagged = flags.has(q.id);
          const state = [t(done ? "exam.answered" : "exam.blank"), flagged ? t("exam.flagged") : ""].filter(Boolean).join(", ");
          return (
            <li key={q.id}>
              <button
                type="button"
                aria-current={i === current ? "step" : undefined}
                aria-label={t("exam.mapItem", { n: i + 1, state })}
                onClick={() => onGo(i)}
                className={`min-h-11 w-full rounded-field border border-control font-semibold aria-[current=step]:ring-3 aria-[current=step]:ring-ink ${done ? "bg-brand text-paper" : "bg-paper"}`}
              >
                {i + 1}
                {flagged && <span className="ml-1 rounded-field bg-signal px-1 text-ink">{t("exam.mark")}</span>}
              </button>
            </li>
          );
        })}
      </ol>
      <p className="text-table text-muted">{t("exam.legend")}</p>
    </nav>
  );
}
