import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { errorText } from "@/shared/lib/api";
import type { Attempt } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { SaveState } from "@/shared/ui/SaveState";
import { QuestionMap } from "./QuestionMap";
import { QuestionView } from "./QuestionView";
import { useAnswers } from "./useAnswers";
import type { useSubmit } from "./useSubmit";

const clock = (seconds: number) => {
  const two = (n: number) => String(n).padStart(2, "0");
  const h = Math.floor(seconds / 3600);
  return `${h ? `${h}:` : ""}${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
};

type Props = { attempt: Attempt; userId: string; offset: number; submit: ReturnType<typeof useSubmit> };

export function Sitting({ attempt, userId, offset, submit }: Props) {
  const [params, setParams] = useSearchParams();
  const [flags, setFlags] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [unsentWarning, setUnsentWarning] = useState(0);
  const [closed, setClosed] = useState(false);
  const answers = useAnswers(userId, attempt, () => setClosed(true));
  const questions = [...attempt.questions].sort((a, b) => a.position - b.position);
  const index = Math.min(questions.length - 1, Math.max(0, Number(params.get("cau") ?? 1) - 1 || 0));
  const question = questions[index];
  const left = Math.max(0, Math.ceil((Date.parse(attempt.deadlineAt) - now - offset) / 1000));
  const timeUp = left === 0 || closed;
  const blank = questions.filter((q) => !answers.value(q.id).join("").trim()).length;

  const go = (next: number) => {
    if (next < 0 || next >= questions.length) return;
    if (question?.kind === "written") void answers.send(question.id);
    const copy = new URLSearchParams(params);
    copy.set("cau", String(next + 1));
    setParams(copy, { replace: true, preventScrollReset: true });
  };
  const pick = (optionId: string) => {
    if (!question) return;
    const current = answers.value(question.id);
    if (question.kind === "single") answers.set(question.id, [optionId]);
    else answers.set(question.id, current.includes(optionId) ? current.filter((v) => v !== optionId) : [...current, optionId]);
  };

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Hết giờ: gửi nốt rồi nộp, lỗi mạng thì thử lại cho tới khi được.
  const { run, pending, error } = submit;
  const latest = useRef({ flush: answers.flush, run });
  latest.current = { flush: answers.flush, run };
  useEffect(() => {
    if (!timeUp || pending) return;
    const retry = setTimeout(() => void latest.current.flush().finally(() => latest.current.run()), error ? 5000 : 0);
    return () => clearTimeout(retry);
  }, [timeUp, pending, error]);

  const keys = useRef<(event: KeyboardEvent) => void>(() => {});
  keys.current = (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || confirming || timeUp || !question) return;
    const target = event.target as HTMLElement;
    if (target.tagName === "TEXTAREA") return;
    const option = question.options[Number(event.key) - 1];
    if (option) return pick(option.id);
    // Trên ô chọn, mũi tên giữ nghĩa mặc định của trình duyệt.
    if (target.tagName === "INPUT") return;
    if (event.key === "ArrowLeft") go(index - 1);
    if (event.key === "ArrowRight") go(index + 1);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const finish = async () => {
    const unsent = await answers.flush();
    setUnsentWarning(unsent);
    if (unsent === 0) run();
  };

  if (!question) return null;
  const flagged = flags.has(question.id);
  const toggleFlag = () => {
    const next = new Set(flags);
    if (!next.delete(question.id)) next.add(question.id);
    setFlags(next);
  };

  return (
    <div className="mx-auto grid max-w-5xl grid-cols-[minmax(0,1fr)] gap-4">
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b-2 border-ink pb-2">
        <h1 className="text-body font-bold">{t("exam.question", { n: index + 1, total: questions.length })}</h1>
        <p className={`text-section font-bold tabular-nums ${left <= 300 ? "rounded-field bg-signal px-2" : ""}`}>{t("exam.left", { time: clock(left) })}</p>
        <SaveState status={answers.status} />
      </header>
      <p role="alert" className="font-semibold text-wait">
        {timeUp ? t("exam.timeup") : left <= 60 ? t("exam.warn1") : left <= 300 ? t("exam.warn5") : ""}
      </p>
      {answers.error && (
        <p role="alert" className="font-semibold text-bad">
          {answers.error}
        </p>
      )}
      {answers.conflicts.map((c) => {
        const q = questions.find((x) => x.id === c.questionId);
        const show = (value: string[]) =>
          value.map((v) => q?.options.find((o) => o.id === v)?.text ?? v).join("; ") || t("exam.conflict.empty");
        return (
          <div key={c.questionId} role="alert" className="grid justify-items-start gap-2 border-l-8 border-signal bg-paper p-4">
            <p className="font-bold">{t("exam.conflict", { n: questions.indexOf(q!) + 1 })}</p>
            <p className="break-words">{t("exam.conflict.server", { value: show(c.server) })}</p>
            <p className="break-words">{t("exam.conflict.mine", { value: show(answers.value(c.questionId)) })}</p>
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => answers.resolve(c, true)}>{t("exam.conflict.keep")}</Button>
              <Button onClick={() => answers.resolve(c, false)}>{t("exam.conflict.take")}</Button>
            </div>
          </div>
        );
      })}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_240px]">
        <div className="grid gap-4">
          <QuestionView
            key={question.id}
            question={question}
            value={answers.value(question.id)}
            disabled={timeUp}
            onPick={pick}
            onWrite={(text) => answers.set(question.id, text ? [text] : [], 800)}
            onLeave={() => void answers.send(question.id)}
          />
          <div className="flex flex-wrap gap-3">
            <Button onClick={() => go(index - 1)} disabled={index === 0}>
              {t("exam.prev")}
            </Button>
            <Button look="primary" onClick={() => go(index + 1)} disabled={index === questions.length - 1}>
              {t("exam.next")}
            </Button>
            <Button aria-pressed={flagged} onClick={toggleFlag}>
              {t(flagged ? "exam.unflag" : "exam.flag")}
            </Button>
          </div>
          <p className="text-table text-muted max-md:hidden">{t("exam.keys")}</p>
        </div>
        <aside className="grid gap-3">
          <QuestionMap questions={questions} current={index} flags={flags} answered={(id) => Boolean(answers.value(id).join("").trim())} onGo={go} />
          {error && !timeUp && (
            <p role="alert" className="font-semibold text-bad">
              {errorText(error)}
            </p>
          )}
          <Button look="cta" disabled={pending || timeUp} onClick={() => setConfirming(true)}>
            {t(pending ? "exam.submitting" : "exam.submit")}
          </Button>
        </aside>
      </div>
      <Dialog open={confirming && !timeUp} onClose={() => setConfirming(false)} title={t("exam.confirm.title")}>
        <div className="grid gap-2">
          <p className="font-semibold">{blank > 0 ? t("exam.confirm.blank", { n: blank }) : t("exam.confirm.all", { n: questions.length })}</p>
          {flags.size > 0 && <p>{t("exam.confirm.flagged", { n: flags.size })}</p>}
          <p>{t("exam.confirm.final")}</p>
          {unsentWarning > 0 && (
            <p role="alert" className="font-semibold text-bad">
              {t("exam.unsent", { n: unsentWarning })}
            </p>
          )}
          {error && (
            <p role="alert" className="font-semibold text-bad">
              {errorText(error)}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-3 pt-3">
            <Button onClick={() => setConfirming(false)}>{t("exam.confirm.no")}</Button>
            <Button look="cta" disabled={pending} onClick={() => void finish()}>
              {t(pending ? "exam.submitting" : "exam.confirm.yes")}
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
