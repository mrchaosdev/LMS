import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { Field, INPUT } from "@/shared/ui/Field";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { DrawsEditor, drawOk, type DrawRow } from "./DrawsEditor";
import { focusIfLost, keepFocus } from "./keepFocus";
import { versionKey, type BankQuestion, type ExamDraft, type Version } from "./types";

const ICON = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-field hover:bg-selected disabled:opacity-40";

function Bank({ courseId, chosen, onAdd }: { courseId: string; chosen: Set<string>; onAdd: (q: BankQuestion) => void }) {
  const list = useList<BankQuestion>(["questions", courseId], `/courses/${courseId}/questions`, { filters: ["q"], prefix: "nh." });
  return (
    <section aria-label={t("exam2.bank")} className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2 bg-paper p-3">
      <h3 className="font-bold">{t("exam2.bank")}</h3>
      <SearchField label={t("bank.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
      {list.error ? (
        <p role="alert" className="font-semibold text-bad">
          {errorText(list.error)}
        </p>
      ) : null}
      {!list.rows ? (
        !list.error && <Loading />
      ) : list.rows.length === 0 ? (
        <p>{t(list.filtered ? "list.none" : "bank.empty")}</p>
      ) : (
        <ul className="border-t-2 border-ink">
          {list.rows.map((q) => (
            <li key={q.id} className="flex flex-wrap items-center gap-2 border-b border-line py-2">
              <span className="min-w-0 flex-1 basis-40 break-words">
                {q.text.slice(0, 160)}
                <span className="block text-table text-muted">
                  {q.topic}, {t(`bank.kind.${q.kind}`)}
                </span>
              </span>
              <Button disabled={chosen.has(q.id)} onClick={() => onAdd(q)}>
                {t(chosen.has(q.id) ? "exam2.added" : "exam2.add")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Pager list={list} />
      <Link to={`/khoa/${courseId}/cau-hoi`} className="inline-flex min-h-11 items-center underline underline-offset-4">
        {t("exam2.openBank")}
      </Link>
    </section>
  );
}

const inRange = (text: string, max: number) => {
  const n = Number(text);
  return Number.isInteger(n) && n >= 1 && n <= max;
};

export function ExamForm({ version, exam, onDirty, onClose, onReload }: { version: Version; exam: ExamDraft; onDirty: (dirty: boolean) => void; onClose: () => void; onReload: () => void }) {
  const client = useQueryClient();
  const editable = version.can.edit;
  const start = () => ({
    title: exam.title,
    duration: String(exam.durationMinutes),
    pass: String(exam.passPercent),
    attempts: String(exam.maxAttempts),
    questions: exam.questions.map((q) => ({ ...q, pointsText: String(q.points) })),
    draws: (exam.draws ?? []).map((d, i): DrawRow => ({ key: String(i), topic: d.topic, difficulty: d.difficulty, countText: String(d.count), pointsText: String(d.points), available: d.available })),
  });
  const [data, setData] = useState(start);
  const [dirty, setDirty] = useState(false);
  const latest = useRef(data);
  const status = useRef<HTMLParagraphElement>(null);
  const [removing, setRemoving] = useState(false);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const set = (patch: Partial<typeof data>) => {
    latest.current = { ...latest.current, ...patch };
    setData(latest.current);
    setDirty(true);
  };
  const save = useMutation({
    mutationFn: (sent: typeof data) =>
      api<ExamDraft>(`/exams/${exam.id}`, {
        method: "PUT",
        body: {
          rowVersion: exam.rowVersion,
          title: sent.title.trim(),
          durationMinutes: Number(sent.duration),
          passPercent: Number(sent.pass),
          maxAttempts: Number(sent.attempts),
          questions: sent.questions.map((q) => ({ id: q.id, points: Number(q.pointsText) })),
          draws: sent.draws.map((d) => ({ topic: d.topic, difficulty: d.difficulty, count: Number(d.countText), points: Number(d.pointsText) })),
        },
      }),
    onSuccess: (saved, sent) => {
      client.setQueryData(["exam", exam.id], saved);
      // Sửa tiếp trong lúc đang lưu thì phần mới vẫn là chưa lưu.
      if (latest.current === sent) {
        const draws = sent.draws.map((d, i) => ({ ...d, available: saved.draws?.[i]?.available }));
        latest.current = { ...sent, draws };
        setData(latest.current);
        setDirty(false);
        focusIfLost(status.current);
      }
      void client.invalidateQueries({ queryKey: versionKey(version.id) });
    },
  });
  const remove = useMutation({
    mutationFn: () => api(`/exams/${exam.id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setDirty(false);
      await client.invalidateQueries({ queryKey: versionKey(version.id) });
      onClose();
    },
  });
  const valid = data.title.trim() !== "" && inRange(data.duration, 480) && inRange(data.pass, 100) && inRange(data.attempts, 100) && data.questions.every((q) => inRange(q.pointsText, 100)) && data.draws.every(drawOk);
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (valid && !save.isPending) save.mutate(latest.current);
  };
  const move = (i: number, by: number, button: HTMLButtonElement) => {
    keepFocus(button);
    const next = [...data.questions];
    const [q] = next.splice(i, 1);
    next.splice(i + by, 0, q!);
    set({ questions: next });
  };
  const number = (label: string, key: "duration" | "pass" | "attempts", max: number) => (
    <Field label={label} inputMode="numeric" value={data[key]} disabled={!editable} error={inRange(data[key], max) ? undefined : t("exam2.range", { max })} onChange={(e) => set({ [key]: e.target.value })} />
  );
  const total = data.questions.reduce((sum, q) => sum + (Number(q.pointsText) || 0), 0);
  // Máy chủ không xóa đề đang gắn vào điều kiện đạt, nên nói trước.
  const usedBy = version.criteria.find((c) => c.examId === exam.id);
  const conflict = save.error instanceof ApiError && save.error.title === "conflict";

  return (
    <div className={`grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-6 ${editable ? "lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : ""}`}>
      <form className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 bg-paper p-3" onSubmit={send}>
        <Field label={t("exam2.title")} maxLength={200} value={data.title} disabled={!editable} onChange={(e) => set({ title: e.target.value })} />
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 sm:grid-cols-3">
          {number(t("exam2.duration"), "duration", 480)}
          {number(t("exam2.pass"), "pass", 100)}
          {number(t("exam2.attempts"), "attempts", 100)}
        </div>
        <h3 role="status" className="font-bold">
          {t("exam2.total", { n: data.questions.length, points: total })}
        </h3>
        {data.questions.length === 0 ? (
          <p className="text-muted">{t(editable ? "exam2.noQuestions" : "exam2.noQuestionsLocked")}</p>
        ) : (
          <ol className="border-t-2 border-ink">
            {data.questions.map((q, i) => (
              <li key={q.id} className="grid grid-cols-[minmax(0,1fr)] gap-1 border-b border-line py-2">
                <p className="break-words">
                  <b>{i + 1}.</b> {q.text}
                  {q.retired && <span className="block font-semibold text-wait">{t("exam2.retired")}</span>}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="mr-auto flex items-center gap-2">
                    {t("exam2.points")}
                    <input inputMode="numeric" className={`${INPUT} max-w-20`} disabled={!editable} aria-invalid={inRange(q.pointsText, 100) ? undefined : true} value={q.pointsText} onChange={(e) => set({ questions: data.questions.map((x) => (x.id === q.id ? { ...x, pointsText: e.target.value } : x)) })} />
                  </label>
                  {editable && (
                    <>
                      <button type="button" className={ICON} aria-label={t("exam2.up", { n: i + 1 })} disabled={i === 0} onClick={(e) => move(i, -1, e.currentTarget)}>
                        <ChevronUp className="size-5" aria-hidden="true" />
                      </button>
                      <button type="button" className={ICON} aria-label={t("exam2.down", { n: i + 1 })} disabled={i === data.questions.length - 1} onClick={(e) => move(i, 1, e.currentTarget)}>
                        <ChevronDown className="size-5" aria-hidden="true" />
                      </button>
                      <button type="button" className={ICON} aria-label={t("exam2.drop", { n: i + 1 })} onClick={() => set({ questions: data.questions.filter((x) => x.id !== q.id) })}>
                        <Trash2 className="size-5" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
        <DrawsEditor courseId={version.course.id} rows={data.draws} editable={editable} onChange={(draws) => set({ draws })} />
        {(save.error || remove.error) && (
          <div role="alert" className="grid justify-items-start gap-2 border-l-8 border-bad pl-3">
            <p className="font-semibold text-bad">{conflict ? t("exam2.conflict") : remove.error instanceof ApiError && remove.error.title === "in_use" ? t("exam2.inUse") : errorText(save.error ?? remove.error)}</p>
            {conflict && (
              <Button onClick={onReload}>
                {t("lesson.reload")}
              </Button>
            )}
          </div>
        )}
        {editable && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" look="primary" disabled={!dirty || !valid || save.isPending}>
              {t("exam2.save")}
            </Button>
            <p ref={status} tabIndex={-1} role="status" className="text-table">
              {save.isPending ? t("save.saving") : dirty ? t("saveLine.waiting") : save.isSuccess ? t("exam2.saved") : ""}
            </p>
            {usedBy ? (
              <p className="w-full text-table text-muted">{t("exam2.used", { label: usedBy.label })}</p>
            ) : removing ? (
              <span className="ml-auto flex flex-wrap items-center gap-2">
                <span>{t("exam2.removeAsk")}</span>
                <Button disabled={remove.isPending} onClick={() => remove.mutate()}>
                  {t("exam2.removeYes")}
                </Button>
                <Button onClick={() => setRemoving(false)}>{t("outline.keep")}</Button>
              </span>
            ) : (
              <Button className="ml-auto" onClick={() => setRemoving(true)}>
                {t("exam2.remove")}
              </Button>
            )}
          </div>
        )}
      </form>
      {editable && <Bank courseId={version.course.id} chosen={new Set(data.questions.map((q) => q.id))} onAdd={(q) => set({ questions: [...data.questions, { ...q, points: 1, pointsText: "1" }] })} />}
    </div>
  );
}
