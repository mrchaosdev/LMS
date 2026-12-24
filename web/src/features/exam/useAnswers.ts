import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { answerAccepted, keepAnswer, readDraft } from "@/shared/lib/draft";
import type { Attempt, SavedAnswer } from "@/shared/lib/types";
import type { SaveStatus } from "@/shared/ui/SaveState";

export type Conflict = { questionId: string; server: string[]; revision: number };
type Entry = { revision: number; value: string[]; sent: number };
const RETRY_MS = 5000;

/** Giữ đáp án: ghi bản nháp trên máy trước, gửi lên sau, mất mạng thì tự gửi lại. */
export function useAnswers(userId: string, attempt: Attempt, onClosed: () => void) {
  const store = useRef<Record<string, Entry> | null>(null);
  if (!store.current) {
    const draft = readDraft(userId, attempt.id);
    store.current = Object.fromEntries(
      attempt.questions.map((q) => {
        const saved = q.saved ?? { revision: 0, value: [] };
        const local = draft[q.id];
        return [q.id, local && local.revision > saved.revision ? { ...local, sent: saved.revision } : { ...saved, sent: saved.revision }];
      }),
    );
  }
  const entries = store.current;
  const [, setTick] = useState(0);
  const redraw = useCallback(() => setTick((n) => n + 1), []);
  const [status, setStatus] = useState<SaveStatus>({ state: "idle" });
  const [error, setError] = useState("");
  const [conflicts, setConflicts] = useState<Conflict[]>([]);
  const flying = useRef(new Map<string, Promise<void>>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const blocked = useRef(new Set<string>());
  const closed = useRef(onClosed);
  closed.current = onClosed;

  const send = useCallback(
    (questionId: string): Promise<void> => {
      clearTimeout(timers.current.get(questionId));
      const running = flying.current.get(questionId);
      if (running) return running.then(() => send(questionId));
      const entry = entries[questionId];
      if (!entry || entry.revision <= entry.sent || blocked.current.has(questionId)) return Promise.resolve();
      const { revision, value } = entry;
      const path = `/attempts/${attempt.id}/answers/${questionId}`;
      setStatus({ state: "saving" });
      const task = api<SavedAnswer>(path, { method: "PUT", body: { revision, value } })
        .then(async (saved) => {
          setError("");
          if (saved.accepted) {
            entry.sent = revision;
            answerAccepted(userId, attempt.id, questionId, revision);
            setStatus({ state: "saved", at: saved.savedAt });
            return;
          }
          // Máy chủ đang giữ bản mới hơn: đọc ra để người làm tự chọn, không ghi đè.
          const fresh = await api<Attempt>(`/attempts/${attempt.id}`);
          const server = fresh.questions.find((q) => q.id === questionId)?.saved?.value ?? [];
          if (server.join("\n") === value.join("\n")) {
            entry.sent = entry.revision = saved.revision;
            answerAccepted(userId, attempt.id, questionId, saved.revision);
            return;
          }
          blocked.current.add(questionId);
          setStatus({ state: "idle" });
          setConflicts((list) => [...list.filter((c) => c.questionId !== questionId), { questionId, server, revision: saved.revision }]);
        })
        .catch((cause: unknown) => {
          if (cause instanceof ApiError && (cause.code === "attempt_closed" || cause.code === "deadline_passed")) return closed.current();
          if (cause instanceof ApiError && cause.status < 500) {
            setStatus({ state: "idle" });
            setError(errorText(cause));
            return;
          }
          setStatus({ state: "offline" });
          timers.current.set(questionId, setTimeout(() => void send(questionId), RETRY_MS));
        })
        .finally(() => {
          flying.current.delete(questionId);
          redraw();
        });
      flying.current.set(questionId, task);
      return task;
    },
    [attempt.id, entries, userId, redraw],
  );

  const set = (questionId: string, value: string[], delay = 0) => {
    const entry = entries[questionId];
    if (!entry) return;
    entry.value = value;
    entry.revision += 1;
    keepAnswer(userId, attempt.id, questionId, { revision: entry.revision, value });
    redraw();
    clearTimeout(timers.current.get(questionId));
    if (delay) timers.current.set(questionId, setTimeout(() => void send(questionId), delay));
    else void send(questionId);
  };

  const unsent = () => Object.values(entries).filter((e) => e.revision > e.sent).length;
  /** Gửi hết phần còn lại, trả số đáp án vẫn chưa tới máy chủ. */
  const flush = async () => {
    await Promise.all(Object.keys(entries).map(send));
    return unsent();
  };

  const resolve = (conflict: Conflict, keepMine: boolean) => {
    const entry = entries[conflict.questionId];
    if (!entry) return;
    blocked.current.delete(conflict.questionId);
    setConflicts((list) => list.filter((c) => c !== conflict));
    entry.sent = conflict.revision;
    if (keepMine) {
      entry.revision = conflict.revision;
      set(conflict.questionId, entry.value);
    } else {
      entry.revision = conflict.revision;
      entry.value = conflict.server;
      answerAccepted(userId, attempt.id, conflict.questionId, conflict.revision);
      redraw();
    }
  };

  useEffect(() => {
    const all = () => Object.keys(entries).forEach((id) => void send(id));
    all();
    window.addEventListener("online", all);
    const pending = timers.current;
    return () => {
      window.removeEventListener("online", all);
      pending.forEach(clearTimeout);
    };
  }, [entries, send]);

  return { value: (id: string) => entries[id]?.value ?? [], set, send, flush, unsent, status, error, conflicts, resolve };
}
