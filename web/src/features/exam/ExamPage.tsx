import { useQuery } from "@tanstack/react-query";
import { useParams, useSearchParams } from "react-router";
import { api } from "@/shared/lib/api";
import { useMe } from "@/shared/lib/session";
import type { Attempt } from "@/shared/lib/types";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { ResultView } from "./ResultView";
import { Sitting } from "./Sitting";
import { useSubmit } from "./useSubmit";

function Exam({ attempt, userId, offset }: { attempt: Attempt; userId: string; offset: number }) {
  const [params] = useSearchParams();
  const enrollmentId = params.get("ghidanh");
  const submit = useSubmit(userId, attempt);
  if (submit.result) return <ResultView result={submit.result} enrollmentId={enrollmentId} />;
  if (attempt.status !== "in_progress")
    return submit.error ? <ErrorState error={submit.error} onRetry={() => submit.run()} /> : <Loading rows={3} />;
  return <Sitting attempt={attempt} userId={userId} offset={offset} submit={submit} />;
}

export function ExamPage() {
  const { attemptId = "" } = useParams();
  const { data: me } = useMe();
  const query = useQuery({
    queryKey: ["attempt", attemptId],
    queryFn: ({ signal }) => api<Attempt>(`/attempts/${attemptId}`, { signal }),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (!query.data || !me)
    return (
      <div className="mx-auto max-w-3xl">
        {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={6} />}
      </div>
    );
  // Đếm ngược theo giờ máy chủ: chênh lệch với đồng hồ máy được trừ đi.
  return <Exam key={attemptId} attempt={query.data} userId={me.id} offset={Date.parse(query.data.serverNow) - query.dataUpdatedAt} />;
}
