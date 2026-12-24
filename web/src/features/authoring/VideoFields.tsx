import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "@/shared/i18n";
import type { VideoBlock, VideoCue } from "@/shared/lesson/types";
import { clock } from "@/shared/lesson/video/ranges";
import { Button } from "@/shared/ui/Button";
import { Field, INPUT } from "@/shared/ui/Field";
import { TextArea } from "@/shared/ui/TextArea";

type Data = VideoBlock["data"];

/** Đọc độ dài từ chính tệp: máy chủ cần nó để tính phần trăm đã xem. */
function useDuration(url: string | undefined, known: number | null | undefined, onRead: (seconds: number) => void) {
  const [failed, setFailed] = useState(false);
  const read = useRef(onRead);
  read.current = onRead;
  useEffect(() => {
    setFailed(false);
    if (!url || known) return;
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.onerror = () => setFailed(true);
    const done = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) read.current(Math.min(36000, Math.max(1, Math.round(probe.duration))));
      else if (probe.duration === Infinity) probe.currentTime = 1e9; // Tệp ghi trực tiếp không có độ dài ở đầu.
      else setFailed(true);
    };
    probe.onloadedmetadata = done;
    probe.ondurationchange = () => Number.isFinite(probe.duration) && done();
    probe.src = url;
    return () => {
      probe.onloadedmetadata = probe.ondurationchange = probe.onerror = null;
      probe.removeAttribute("src");
    };
  }, [url, known]);
  return failed;
}

const parseAt = (text: string) => {
  const parts = text.trim().split(":").map(Number);
  return text.trim() && parts.every((n) => Number.isInteger(n) && n >= 0) ? parts.reduce((sum, n) => sum * 60 + n, 0) : null;
};

function Cue({ cue, n, length, onChange, onRemove }: { cue: VideoCue; n: number; length: number; onChange: (cue: VideoCue) => void; onRemove: () => void }) {
  const [at, setAt] = useState(clock(cue.at));
  const seconds = parseAt(at);
  const bad = seconds === null || seconds > (length || 36000);
  const set = (patch: Partial<VideoCue>) => onChange({ ...cue, ...patch });
  const option = () => ({ id: crypto.randomUUID(), text: "", correct: false });
  return (
    <fieldset className="grid min-w-0 gap-2 border-l-4 border-brand bg-surface p-3">
      <legend className="sr-only">{t("cue.nth", { n })}</legend>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-48">
          <Field
            label={t("cue.at")}
            inputMode="numeric"
            value={at}
            error={bad ? t("cue.atBad") : undefined}
            onChange={(e) => {
              setAt(e.target.value);
              const next = parseAt(e.target.value);
              if (next !== null && next <= (length || 36000)) set({ at: next });
            }}
          />
        </div>
        <Button onClick={onRemove}>{t("cue.remove", { n })}</Button>
      </div>
      <TextArea label={t("cue.prompt")} rows={2} maxLength={2000} value={cue.prompt} onChange={(e) => set({ prompt: e.target.value })} />
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-brand"
          checked={cue.multiple}
          onChange={(e) => {
            const first = cue.options.findIndex((o) => o.correct);
            set({ multiple: e.target.checked, options: e.target.checked ? cue.options : cue.options.map((o, i) => ({ ...o, correct: i === first })) });
          }}
        />
        {t("cue.multiple")}
      </label>
      <fieldset className="grid gap-2">
        <legend className="mb-1 font-semibold">{t("quiz.options")}</legend>
        {cue.options.map((o, i) => (
          <div key={o.id} className="flex flex-wrap items-center gap-2">
            <input aria-label={t("quiz.option", { n: i + 1 })} placeholder={t("quiz.option", { n: i + 1 })} className={`${INPUT} basis-full sm:flex-1 sm:basis-48`} maxLength={500} value={o.text} onChange={(e) => set({ options: cue.options.map((x) => (x.id === o.id ? { ...x, text: e.target.value } : x)) })} />
            <label className="mr-auto flex min-h-11 items-center gap-2 sm:mr-0">
              <input
                type={cue.multiple ? "checkbox" : "radio"}
                name={`cue-${cue.id}`}
                className="size-5 accent-brand"
                checked={o.correct === true}
                onChange={(e) => set({ options: cue.options.map((x) => (x.id === o.id ? { ...x, correct: e.target.checked } : cue.multiple ? x : { ...x, correct: false })) })}
              />
              {t("quiz.correct")}
            </label>
            <button type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-field border border-control hover:bg-selected" aria-label={t("quiz.remove", { n: i + 1 })} onClick={() => set({ options: cue.options.filter((x) => x.id !== o.id) })}>
              <Trash2 className="size-5" aria-hidden="true" />
            </button>
          </div>
        ))}
        {cue.options.length < 10 && (
          <Button className="justify-self-start" onClick={() => set({ options: [...cue.options, option()] })}>
            {t("quiz.add")}
          </Button>
        )}
      </fieldset>
      <TextArea label={t("quiz.explanation")} rows={2} maxLength={2000} value={cue.explanation ?? ""} onChange={(e) => set({ explanation: e.target.value })} />
    </fieldset>
  );
}

/** Độ dài, mức phải xem và câu hỏi chen giữa của một khối video. */
export function VideoRules({ data, url, onChange }: { data: Data; url: string | undefined; onChange: (patch: Partial<Data>) => void }) {
  const length = data.durationSeconds ?? 0;
  const failed = useDuration(url, data.durationSeconds, (durationSeconds) => onChange({ durationSeconds }));
  const cues = data.cues ?? [];
  const option = () => ({ id: crypto.randomUUID(), text: "", correct: false });
  return (
    <>
      {url && (
        <p role="status" className={`text-table ${failed ? "font-semibold text-bad" : "text-muted"}`}>
          {length ? t("video.duration", { time: clock(length) }) : t(failed ? "video.noDuration" : "video.reading")}
        </p>
      )}
      <Field
        label={t("video.minPercent")}
        hint={t("video.minHint")}
        inputMode="numeric"
        value={data.minPercent ?? ""}
        onChange={(e) => {
          const n = Math.min(100, Number(e.target.value.replace(/\D/g, "")));
          onChange({ minPercent: n || null });
        }}
      />
      <div className="grid gap-2">
        <p className="font-semibold">{t("cue.legend")}</p>
        <p className="text-table text-muted">{t("cue.hint")}</p>
        {cues.map((cue, i) => (
          <Cue key={cue.id} cue={cue} n={i + 1} length={length} onChange={(next) => onChange({ cues: cues.map((c) => (c.id === cue.id ? next : c)) })} onRemove={() => onChange({ cues: cues.filter((c) => c.id !== cue.id) })} />
        ))}
        {cues.length < 20 && (
          <Button className="justify-self-start" onClick={() => onChange({ cues: [...cues, { id: crypto.randomUUID(), at: 0, prompt: "", multiple: false, explanation: "", options: [option(), option()] }] })}>
            {t("cue.add")}
          </Button>
        )}
      </div>
    </>
  );
}
