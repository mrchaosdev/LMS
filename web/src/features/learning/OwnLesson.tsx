import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { formatTime, t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { LessonBlocks } from "@/shared/lesson/LessonBlocks";
import type { Block, BlockResult, LessonAsset } from "@/shared/lesson/types";
import { Button, buttonClass } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { patient } from "./patient";
import { enrollmentKey } from "./queries";

type LearnerLesson = {
  id: string; title: string; minutes: number | null; blocks: Block[]; assets: LessonAsset[];
  lastBlock: string | null; answers: Record<string, BlockResult>; completedAt: string | null;
};

type Props = { enrollmentId: string; lessonId: string; next: { to: string; label: string } };

/** Ghi chỗ đang đọc sau khi ngừng cuộn, để lần sau mở lại đúng đó. */
function usePosition(path: string, lesson: LearnerLesson | undefined, signal: () => AbortSignal, waiting: (held: boolean) => void) {
  const sent = useRef<string | null>(null);
  useEffect(() => {
    if (!lesson) return;
    sent.current ??= lesson.lastBlock;
    let timer: ReturnType<typeof setTimeout>;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        // Khối đầu tiên còn thấy dưới mép trên màn hình.
        const here = lesson.blocks.find((b) => (document.getElementById(`khoi-${b.id}`)?.getBoundingClientRect().bottom ?? 0) > 120)?.id;
        if (!here || here === sent.current) return;
        sent.current = here;
        // Ghi chỗ đọc hỏng thì không đáng làm phiền người học.
        patient(() => api(`${path}/position`, { method: "PUT", body: { blockId: here }, keepalive: true }), signal(), waiting).catch(() => {});
      }, 800);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener("scroll", onScroll);
    };
  }, [path, lesson, signal, waiting]);
}

export function OwnLesson({ enrollmentId, lessonId, next }: Props) {
  const client = useQueryClient();
  const path = `/enrollments/${enrollmentId}/lessons/${lessonId}`;
  const key = ["my-lesson", enrollmentId, lessonId];
  const query = useQuery({ queryKey: key, queryFn: ({ signal }) => api<LearnerLesson>(path, { signal }), staleTime: Infinity, gcTime: 0, refetchOnReconnect: false });
  const lesson = query.data;
  const [held, setHeld] = useState(false);
  const [resumed, setResumed] = useState(false);

  const control = useRef<AbortController>(null);
  const [signal] = useState(() => () => (control.current ??= new AbortController()).signal);
  useEffect(
    () => () => {
      control.current?.abort();
      control.current = null;
    },
    [],
  );

  // Mở lại đúng chỗ đang đọc dở, chỉ một lần.
  const restored = useRef(false);
  useEffect(() => {
    if (!lesson || restored.current) return;
    restored.current = true;
    if (!lesson.lastBlock || lesson.lastBlock === lesson.blocks[0]?.id) return;
    const target = document.getElementById(`khoi-${lesson.lastBlock}`);
    if (!target) return;
    target.scrollIntoView({ block: "start" });
    setResumed(true);
  }, [lesson]);
  usePosition(path, lesson, signal, setHeld);

  // Đã cuộn đi chỗ khác thì lời báo hết việc, không che chữ nữa.
  useEffect(() => {
    if (!resumed) return;
    const from = window.scrollY;
    const onScroll = () => {
      if (Math.abs(window.scrollY - from) > 200) setResumed(false);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [resumed]);

  const answer = async (blockId: string, choice: string[]) => {
    const result = await patient(() => api<BlockResult>(`${path}/answers`, { method: "POST", body: { blockId, choice } }), signal(), setHeld);
    client.setQueryData<LearnerLesson>(key, (now) => now && { ...now, answers: { ...now.answers, [blockId]: result } });
    return result;
  };
  const complete = useMutation({
    mutationFn: () => patient(() => api<{ completedAt: string }>(`${path}/completion`, { method: "POST" }), signal(), setHeld),
    onSuccess: ({ completedAt }) => {
      client.setQueryData<LearnerLesson>(key, (now) => now && { ...now, completedAt });
      void client.invalidateQueries({ queryKey: enrollmentKey(enrollmentId) });
    },
  });

  if (!lesson)
    return <div className="mx-auto w-full max-w-[70ch] px-4 py-6">{query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={6} />}</div>;

  // Còn câu nào chưa làm thì nói rõ, bấm là tới.
  const todo = lesson.blocks.flatMap((b, i) => {
    if (b.type !== "quiz" && b.type !== "scenario") return [];
    const done = lesson.answers[b.id];
    const why = !done ? "own.unanswered" : b.type === "quiz" && b.data.mustPass && !done.correct ? "own.mustPass" : null;
    return why ? [{ id: b.id, text: t(why, { n: i + 1, question: b.type === "quiz" ? b.data.prompt : b.data.question }) }] : [];
  });
  const go = (id: string) => {
    const target = document.getElementById(`khoi-${id}`);
    target?.scrollIntoView({ block: "start" });
    target?.querySelector<HTMLElement>("input:not(:disabled)")?.focus({ preventScroll: true });
  };

  return (
    <div className="mx-auto grid w-full max-w-[75ch] grid-cols-[minmax(0,1fr)] content-start gap-6 bg-paper px-4 py-6 md:px-8">
      {held && (
        <p role="alert" className="sticky top-0 z-10 border-l-8 border-signal bg-surface p-3 font-semibold">
          {t("own.offline")}
        </p>
      )}
      {resumed && (
        <div role="status" className="fixed inset-x-0 bottom-0 z-10 flex flex-wrap items-center justify-center gap-3 border-t-2 border-ink bg-surface px-4 py-2">
          <p>{t("own.resumed")}</p>
          <Button
            onClick={() => {
              window.scrollTo({ top: 0 });
              setResumed(false);
            }}
          >
            {t("own.fromStart")}
          </Button>
        </div>
      )}
      <LessonBlocks blocks={lesson.blocks} assets={Object.fromEntries(lesson.assets.map((a) => [a.id, a]))} answers={lesson.answers} onAnswer={answer} />
      <div className="grid gap-3 border-t-2 border-ink pt-4">
        {lesson.completedAt ? (
          <>
            <p role="status" className="font-bold text-ok">
              {t("own.done", { time: formatTime(lesson.completedAt) })}
            </p>
            <Link to={next.to} className={buttonClass("cta", "justify-self-start")}>
              {next.label}
            </Link>
          </>
        ) : (
          <>
            {todo.length > 0 && (
              <div id="why" className="grid gap-1">
                <p className="font-bold">{t("own.blocked", { n: todo.length })}</p>
                <ul>
                  {todo.map((item) => (
                    <li key={item.id}>
                      <button type="button" className="min-h-11 py-1 text-left break-words underline underline-offset-4" onClick={() => go(item.id)}>
                        {item.text}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Button look="cta" className="justify-self-start" aria-describedby={todo.length ? "why" : undefined} disabled={todo.length > 0 || complete.isPending} onClick={() => complete.mutate()}>
              {t(complete.isPending ? "own.completing" : "own.complete")}
            </Button>
            {complete.error && (
              <p role="alert" className="font-semibold text-bad">
                {errorText(complete.error)}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
