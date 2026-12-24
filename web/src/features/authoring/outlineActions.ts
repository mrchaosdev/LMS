import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "@/shared/lib/api";
import { findSaver, forgetSaver } from "./store";
import { versionKey, type Chapter, type LessonDraft, type Version } from "./types";

/** Mọi việc làm đổi mục lục. Mỗi lúc chỉ một việc, vì `rowVersion` của mục lục đổi sau mỗi lần lưu. */
export function useOutlineActions(version: Version, open: (lessonId: string) => void) {
  const client = useQueryClient();
  const key = versionKey(version.id);
  const reload = () => client.invalidateQueries({ queryKey: key });
  const opened = async (lesson: LessonDraft) => {
    await reload();
    open(lesson.id);
  };

  const arrange = useMutation({
    mutationFn: (chapters: Chapter[]) =>
      api<Version>(`/course-versions/${version.id}/outline`, {
        method: "PUT",
        body: { rowVersion: version.rowVersion, chapters: chapters.map((c) => ({ title: c.title, lessonIds: c.lessons.map((l) => l.id) })) },
      }),
    // Hiện kết quả trước, máy chủ từ chối thì tải lại bản đúng.
    onMutate: (chapters) => client.setQueryData<Version>(key, { ...version, chapters }),
    onSuccess: (saved) => client.setQueryData(key, saved),
    onError: () => void reload(),
  });
  const add = useMutation({
    mutationFn: (body: { chapter: string; title: string; scormPackageId?: string }) => api<LessonDraft>(`/course-versions/${version.id}/lessons`, { method: "POST", body }),
    onSuccess: opened,
  });
  const copy = useMutation({
    mutationFn: async (lessonId: string) => {
      await findSaver(lessonId)?.flush();
      return api<LessonDraft>(`/lessons/${lessonId}/copy`, { method: "POST" });
    },
    onSuccess: opened,
  });
  const remove = useMutation({
    mutationFn: (lessonId: string) => api(`/lessons/${lessonId}`, { method: "DELETE" }),
    onSuccess: async (_, lessonId) => {
      const all = version.chapters.flatMap((c) => c.lessons);
      const at = all.findIndex((l) => l.id === lessonId);
      forgetSaver(lessonId);
      await reload();
      open(all[at + 1]?.id ?? all[at - 1]?.id ?? "");
    },
  });

  const all = [arrange, add, copy, remove];
  const failed = all.find((m) => m.error)?.error;
  return {
    arrange,
    add,
    copy,
    remove,
    busy: all.some((m) => m.isPending),
    error: failed,
    stale: failed instanceof ApiError && failed.status === 409,
    clear: () => all.forEach((m) => m.reset()),
  };
}

export type OutlineActions = ReturnType<typeof useOutlineActions>;
