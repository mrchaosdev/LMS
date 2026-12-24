import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { api } from "@/shared/lib/api";
import { clearDraft } from "@/shared/lib/draft";
import type { Attempt, Result } from "@/shared/lib/types";

/** Nộp một lần. Lượt đã đóng thì gọi lại để lấy đúng kết quả cũ. */
export function useSubmit(userId: string, attempt: Attempt) {
  const client = useQueryClient();
  const action = useMutation({
    mutationKey: ["submit", attempt.id],
    mutationFn: () => api<Result>(`/attempts/${attempt.id}/submit`, { method: "POST" }),
    onSuccess: () => {
      clearDraft(userId, attempt.id);
      void client.invalidateQueries({ queryKey: ["enrollment"] });
      void client.invalidateQueries({ queryKey: ["enrollments"] });
    },
  });
  const { mutate } = action;
  const closed = attempt.status !== "in_progress";
  useEffect(() => {
    if (closed) mutate();
  }, [closed, mutate]);
  return {
    result: action.data,
    error: action.error,
    pending: action.isPending,
    run: () => {
      if (!action.isPending && !action.data) action.mutate();
    },
  };
}
