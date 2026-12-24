import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorText, NetworkError } from "@/shared/lib/api";
import type { SaveStatus } from "@/shared/ui/SaveState";
import { classKey, learnersKey } from "./queries";

type Marks = Record<string, boolean>;
const UNDO_MS = 4000;
const RETRY_MS = 5000;

/**
 * Một chạm là ghi: thay đổi chờ vài giây để hoàn tác được rồi tự gửi.
 * Mạng yếu thì giữ nguyên trên màn hình và tự gửi lại.
 */
export function useAttendanceQueue(classId: string, sessionId: string) {
  const client = useQueryClient();
  const [pending, setPending] = useState<Marks>({});
  const [undo, setUndo] = useState<Marks[]>([]);
  const [status, setStatus] = useState<SaveStatus>({ state: "idle" });
  const [error, setError] = useState("");
  const queue = useRef<Marks>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busy = useRef(false);
  const path = `/classes/${classId}/sessions/${sessionId}/attendance`;

  const send = useCallback(
    async (keepalive = false) => {
      clearTimeout(timer.current);
      const batch = { ...queue.current };
      const entries = Object.entries(batch).map(([enrollmentId, present]) => ({ enrollmentId, present }));
      if (busy.current || entries.length === 0) return;
      busy.current = true;
      setUndo([]);
      setStatus({ state: "saving" });
      try {
        await api(path, { method: "PUT", body: { entries }, keepalive });
        await client.invalidateQueries({ queryKey: ["attendance", classId, sessionId] });
        // Chạm mới trong lúc đang gửi thì còn lại trong hàng đợi.
        for (const [id, present] of Object.entries(batch)) if (queue.current[id] === present) delete queue.current[id];
        setError("");
        setStatus({ state: "saved", at: new Date().toISOString() });
        void client.invalidateQueries({ queryKey: learnersKey(classId) });
        void client.invalidateQueries({ queryKey: classKey(classId) });
      } catch (cause) {
        const offline = cause instanceof NetworkError || (cause instanceof ApiError && cause.status >= 500);
        setStatus(offline ? { state: "offline" } : { state: "idle" });
        setError(offline ? "" : errorText(cause));
        if (offline) timer.current = setTimeout(() => void send(), RETRY_MS);
        busy.current = false;
        setPending({ ...queue.current });
        return;
      }
      busy.current = false;
      setPending({ ...queue.current });
      if (Object.keys(queue.current).length) timer.current = setTimeout(() => void send(), UNDO_MS);
    },
    [client, classId, sessionId, path],
  );

  const apply = () => {
    setPending({ ...queue.current });
    clearTimeout(timer.current);
    if (Object.keys(queue.current).length) timer.current = setTimeout(() => void send(), UNDO_MS);
  };
  const mark = (marks: Marks) => {
    const before = { ...queue.current };
    Object.assign(queue.current, marks);
    setUndo((stack) => [...stack, before]);
    setError("");
    apply();
  };
  const undoLast = () => {
    const before = undo.at(-1);
    if (!before) return;
    queue.current = { ...before };
    setUndo(undo.slice(0, -1));
    apply();
  };
  const discard = () => {
    queue.current = {};
    setUndo([]);
    setError("");
    setStatus({ state: "idle" });
    apply();
  };

  useEffect(() => {
    const flush = () => void send(true);
    const online = () => void send();
    window.addEventListener("pagehide", flush);
    window.addEventListener("online", online);
    return () => {
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("online", online);
      flush();
    };
  }, [send]);

  return { pending, canUndo: undo.length > 0, status, error, mark, undoLast, discard, retry: () => void send() };
}
