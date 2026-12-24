import { useId, useState } from "react";
import { t } from "@/shared/i18n";
import { errorText } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import type { AnswerBlock, BlockResult, QuizBlock, ScenarioBlock, VideoCue } from "./types";

type Ask = {
  blockId: string;
  legend: string;
  multiple: boolean;
  options: { id: string; text: string }[];
  result: BlockResult | undefined;
  onAnswer: AnswerBlock;
  kind: "quiz" | "scenario";
  onDone?: (result: BlockResult) => void;
};

function Answering({ blockId, legend, multiple, options, result, onAnswer, kind, onDone }: Ask) {
  const name = useId();
  const [picked, setPicked] = useState<string[]>(result?.choice ?? []);
  const [mine, setMine] = useState(result);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState("");
  const done = kind === "quiz" && mine?.correct === true;

  const send = async () => {
    setSending(true);
    setProblem("");
    try {
      const got = await onAnswer(blockId, picked);
      setMine(got);
      onDone?.(got);
    } catch (error) {
      setProblem(errorText(error));
    } finally {
      setSending(false);
    }
  };
  const toggle = (id: string) => {
    setMine(undefined);
    setPicked((now) => (!multiple ? [id] : now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));
  };

  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="mb-2 text-lesson font-semibold break-words">{legend || t("lessonView.noQuestion")}</legend>
      {multiple && <p className="text-table text-muted">{t("lessonView.pickMany")}</p>}
      {options.map((o) => (
        <label key={o.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-field border border-control bg-paper px-3 py-2 has-checked:bg-selected has-disabled:cursor-default">
          <input type={multiple ? "checkbox" : "radio"} name={name} className="size-5 shrink-0 accent-brand" checked={picked.includes(o.id)} disabled={done} onChange={() => toggle(o.id)} />
          <span className="min-w-0 break-words">{o.text || t("lessonView.noOption")}</span>
        </label>
      ))}
      {!done && (
        <Button look="primary" className="justify-self-start" disabled={picked.length === 0 || sending} onClick={() => void send()}>
          {t(sending ? "lessonView.checking" : "lessonView.answer")}
        </Button>
      )}
      <div role="status">
        {mine && (
          <div className={`grid gap-1 border-l-8 bg-paper p-3 ${mine.correct ? "border-ok" : "border-signal"}`}>
            <p className="font-bold">{t(kind === "quiz" ? (mine.correct ? "lessonView.right" : "lessonView.wrong") : mine.correct ? "lessonView.best" : "lessonView.notBest")}</p>
            {mine.feedback && <p className="break-words whitespace-pre-line">{mine.feedback}</p>}
            {mine.explanation && <p className="break-words whitespace-pre-line">{mine.explanation}</p>}
          </div>
        )}
      </div>
      {problem && (
        <p role="alert" className="font-semibold text-bad">
          {problem}
        </p>
      )}
    </fieldset>
  );
}

export function Quiz({ block, result, onAnswer }: { block: QuizBlock; result: BlockResult | undefined; onAnswer: AnswerBlock }) {
  const { prompt, multiple, options } = block.data;
  return <Answering kind="quiz" blockId={block.id} legend={prompt} multiple={multiple} options={options} result={result} onAnswer={onAnswer} />;
}

export function Scenario({ block, result, onAnswer }: { block: ScenarioBlock; result: BlockResult | undefined; onAnswer: AnswerBlock }) {
  const { situation, question, choices } = block.data;
  return (
    <div className="grid gap-3">
      {situation && <p className="border-l-8 border-brand bg-surface p-4 break-words whitespace-pre-line">{situation}</p>}
      <Answering kind="scenario" blockId={block.id} legend={question} multiple={false} options={choices} result={result} onAnswer={onAnswer} />
    </div>
  );
}

/** Câu hỏi chen giữa video: chấm như câu trắc nghiệm trong bài. */
export function CueQuestion({ cue, result, onAnswer, onDone }: { cue: VideoCue; result: BlockResult | undefined; onAnswer: AnswerBlock; onDone?: (result: BlockResult) => void }) {
  return <Answering kind="quiz" blockId={cue.id} legend={cue.prompt} multiple={cue.multiple} options={cue.options} result={result} onAnswer={onAnswer} {...(onDone ? { onDone } : {})} />;
}
