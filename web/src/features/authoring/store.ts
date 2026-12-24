import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "@/shared/lib/api";
import { useMe } from "@/shared/lib/session";
import { LessonSaver } from "./saver";
import { versionKey, type LessonDraft, type Version } from "./types";

const savers = new Map<string, LessonSaver>();
const watchers = new Set<() => void>();
let uploads = 0;
const poke = () => watchers.forEach((w) => w());

export const lessonKey = (id: string) => ["lesson", id] as const;
export const findSaver = (lessonId: string) => savers.get(lessonId);
export const forgetSaver = (lessonId: string) => {
  savers.get(lessonId)?.drop();
  savers.delete(lessonId);
  poke();
};
export const flushAll = () => Promise.all([...savers.values()].map((s) => s.flush()));
export const anyUnsaved = () => [...savers.values()].some((s) => s.unsaved);
/** Bài chưa lưu được vì một lý do cần người xử lý, hoặc máy không giữ được bản nháp. */
export const anyStuck = () => [...savers.values()].some((s) => ["retry", "invalid", "conflict"].includes(s.get().status) || (s.unsaved && s.get().unkept));
export const isUploading = () => uploads > 0;

export function trackUpload() {
  uploads++;
  poke();
  return () => {
    uploads--;
    poke();
  };
}

/** Số liệu của bài vừa lưu đổ vào mục lục đang hiện, khỏi tải lại. */
function reflect(client: QueryClient, saved: LessonDraft) {
  client.setQueryData(lessonKey(saved.id), saved);
  client.setQueryData<Version>(versionKey(saved.versionId), (version) =>
    version && {
      ...version,
      chapters: version.chapters.map((c) => ({
        ...c,
        lessons: c.lessons.map((l) => (l.id === saved.id ? { ...l, title: saved.title, required: saved.required, minutes: saved.minutes, blocks: saved.blocks?.length ?? 0 } : l)),
      })),
    },
  );
}

/** Tải bài và gắn bộ tự lưu. Trả `saver` khi đã có dữ liệu. */
export function useLesson(lessonId: string) {
  const client = useQueryClient();
  const userId = useMe().data?.id ?? "";
  const query = useQuery({ queryKey: lessonKey(lessonId), queryFn: ({ signal }) => api<LessonDraft>(`/lessons/${lessonId}`, { signal }), enabled: lessonId !== "" });
  const [, redraw] = useState(0);
  const data = query.data;
  let saver = savers.get(lessonId);
  useEffect(() => {
    if (!data || data.id !== lessonId) return;
    const found = savers.get(lessonId);
    if (found) return found.adopt(data);
    const made = new LessonSaver(userId, data);
    made.onSaved = (saved) => reflect(client, saved);
    made.subscribe(poke);
    savers.set(lessonId, made);
    redraw((n) => n + 1);
    poke();
  }, [data, lessonId, userId, client]);
  saver = savers.get(lessonId);
  return { saver, error: query.error, refetch: () => void query.refetch() };
}

export function useSnapshot(saver: LessonSaver) {
  return useSyncExternalStore(saver.subscribe, saver.get);
}

/** Vẽ lại khi trạng thái lưu hoặc tải lên của bất kỳ bài nào đổi. */
export function useWork() {
  return useSyncExternalStore(
    (notify) => {
      watchers.add(notify);
      return () => void watchers.delete(notify);
    },
    () => `${uploads}:${[...savers.values()].map((s) => s.get().status).join()}`,
  );
}
