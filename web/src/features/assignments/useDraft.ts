import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { keepLessonDraft, readLessonDraft } from "@/shared/lib/draft";
import { useMe } from "@/shared/lib/session";
import type { Submission } from "@/shared/lib/work";
import type { SaveStatus } from "@/shared/ui/SaveState";

type Backup = { rowVersion: number; body: string };

/**
 * Chữ của bản nháp: gõ xong một nhịp thì gửi, mất mạng thì giữ trong máy và gửi lại,
 * nơi khác đã sửa thì không ghi đè mà hỏi người viết.
 */
export function useDraft(draft: Submission, reload: () => Promise<Submission | undefined>) {
  const userId = useMe().data?.id ?? "";
  const key = `sub:${draft.id}`;
  const [backup] = useState(() => readLessonDraft<Backup>(userId, key));
  const stale = backup && backup.body !== draft.body && backup.rowVersion !== draft.rowVersion;
  const [body, setBody] = useState(backup?.body ?? draft.body);
  const [status, setStatus] = useState<SaveStatus>({ state: "idle" });
  const [error, setError] = useState("");
  /** Bản trên máy chủ khác bản đang gõ. */
  const [theirs, setTheirs] = useState<Submission | null>(stale ? draft : null);
  const text = useRef(body);
  const sent = useRef(draft.body);
  const version = useRef(draft.rowVersion);
  const running = useRef<Promise<boolean> | null>(null);
  const blocked = useRef(Boolean(stale));
  const again = useRef(reload);
  again.current = reload;

  const save = useCallback(async (): Promise<boolean> => {
    if (running.current) await running.current;
    if (blocked.current) return false;
    if (text.current === sent.current) return true;
    const value = text.current;
    const run = (async () => {
      setStatus({ state: "saving" });
      setError("");
      try {
        const saved = await api<Submission>(`/submissions/${draft.id}`, { method: "PUT", body: { rowVersion: version.current, body: value } });
        version.current = saved.rowVersion;
        sent.current = value;
        if (text.current === value) keepLessonDraft(userId, key, null);
        setStatus({ state: "saved", at: new Date().toISOString() });
        return true;
      } catch (e) {
        if (e instanceof ApiError && e.code === "conflict") {
          blocked.current = true;
          const fresh = await again.current().catch(() => undefined);
          setTheirs(fresh ?? draft);
          setStatus({ state: "idle" });
        } else if (e instanceof ApiError) {
          setError(errorText(e));
          setStatus({ state: "idle" });
          if (e.code === "submission_closed") void again.current();
        } else setStatus({ state: "offline" });
        return false;
      }
    })();
    running.current = run;
    const ok = await run;
    running.current = null;
    return ok;
  }, [draft, key, userId]);

  useEffect(() => {
    if (body === sent.current) return;
    const timer = setTimeout(() => void save(), 1500);
    return () => clearTimeout(timer);
  }, [body, save]);
  // Mất mạng thì thử lại đều đặn và ngay khi có mạng.
  useEffect(() => {
    if (status.state !== "offline") return;
    const retry = () => void save();
    const timer = setInterval(retry, 5000);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
    };
  }, [status.state, save]);
  useEffect(() => () => void save(), [save]);

  const change = (value: string) => {
    text.current = value;
    setBody(value);
    keepLessonDraft(userId, key, { rowVersion: version.current, body: value } satisfies Backup);
  };
  const resolve = (mine: boolean) => {
    if (!theirs) return;
    version.current = theirs.rowVersion;
    sent.current = theirs.body;
    blocked.current = false;
    setTheirs(null);
    if (mine) void save();
    else {
      text.current = theirs.body;
      setBody(theirs.body);
      keepLessonDraft(userId, key, null);
    }
  };
  const clear = () => {
    keepLessonDraft(userId, key, null);
    sent.current = text.current;
  };
  return { body, change, status, error, theirs, resolve, save, clear };
}
