import { mountScorm, type PlayerStatus, type ScormState } from "@lms/scorm-player";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { Button, buttonClass } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { Meter } from "@/shared/ui/Meter";
import { PageBody } from "@/shared/ui/PageBand";
import { lessonDone, orderedLessons } from "./next";
import { enrollmentKey, useEnrollment } from "./queries";

type Launch = { launchUrl: string; contentOrigin: string; state: ScormState | null };

function Player({ enrollmentId, lessonId, title }: { enrollmentId: string; lessonId: string; title: string }) {
  const client = useQueryClient();
  const frame = useRef<HTMLIFrameElement>(null);
  const [status, setStatus] = useState<PlayerStatus>("loading");
  const [problem, setProblem] = useState("");
  const [round, setRound] = useState(0);
  const path = `/enrollments/${enrollmentId}/lessons/${lessonId}/scorm`;
  // Trạng thái đã lưu chỉ đọc một lần cho mỗi lần mở, không tải lại giữa chừng.
  const launch = useQuery({
    queryKey: ["scorm", enrollmentId, lessonId, round],
    queryFn: ({ signal }) => api<Launch>(path, { signal }),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });
  const data = launch.data;

  useEffect(() => {
    if (!data || !frame.current) return;
    try {
      const player = mountScorm({
        iframe: frame.current,
        launchUrl: data.launchUrl,
        contentOrigin: data.contentOrigin,
        state: data.state,
        save: async (state, { keepalive }) => {
          const saved = await api<{ accepted: boolean; sequence: number }>(path, { method: "PUT", body: state, keepalive });
          void client.invalidateQueries({ queryKey: enrollmentKey(enrollmentId) });
          return saved;
        },
        onStatus: setStatus,
      });
      return () => player.destroy();
    } catch (error) {
      setProblem(errorText(error));
    }
  }, [data, path, client, enrollmentId]);

  if (!data) return launch.error ? <ErrorState error={launch.error} onRetry={() => void launch.refetch()} /> : <Loading rows={6} />;
  const bad = status === "retrying" || status === "elsewhere";
  const text = { loading: "lesson.loading", ready: "lesson.resume", saving: "lesson.saving", saved: "lesson.saved", retrying: "lesson.retrying", elsewhere: "lesson.elsewhere" } as const;
  return (
    <div className="grid gap-2">
      {problem && (
        <p role="alert" className="font-semibold text-bad">
          {t("lesson.failed")} {problem}
        </p>
      )}
      <div role="status" className={`flex flex-wrap items-center gap-3 ${bad ? "border-l-8 border-signal bg-paper p-3 font-semibold" : "text-table text-muted"}`}>
        <p>{t(text[status])}</p>
        {status === "elsewhere" && (
          <Button
            onClick={() => {
              setStatus("loading");
              setRound((n) => n + 1);
            }}
          >
            {t("lesson.reload")}
          </Button>
        )}
      </div>
      <iframe key={round} ref={frame} title={t("lesson.frame", { title })} className="h-[70dvh] min-h-96 w-full border border-control bg-paper" />
    </div>
  );
}

export function LessonPage() {
  const { enrollmentId = "", lessonId = "" } = useParams();
  const query = useEnrollment(enrollmentId);
  const d = query.data;
  if (!d)
    return <PageBody>{query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={6} />}</PageBody>;
  const lessons = orderedLessons(d);
  const index = lessons.findIndex((l) => l.id === lessonId);
  const lesson = lessons[index];
  const home = `/hoc/${enrollmentId}`;
  if (!lesson?.scorm)
    return (
      <PageBody>
        <p>{lesson ? t("enr.offweb") : t("lesson.missing")}</p>
        <Link to={home} className={buttonClass("primary", "justify-self-start")}>
          {t("lesson.back")}
        </Link>
      </PageBody>
    );
  const playable = lessons.filter((l) => l.scorm);
  const at = playable.indexOf(lesson);
  const prev = playable[at - 1];
  const next = playable[at + 1];
  const done = lessons.filter(lessonDone).length;

  return (
    <>
      <div className="border-b-6 border-signal bg-brand text-paper">
        <div className="mx-auto grid max-w-[1328px] grid-cols-[minmax(0,1fr)] gap-2 px-4 py-3">
          <Link to={home} className="inline-flex min-h-11 items-center justify-self-start underline underline-offset-4">
            {t("lesson.back")}
          </Link>
          <h1 className="text-section font-bold break-words">{lesson.title}</h1>
          <p className="text-table">
            {t("lesson.position", { n: index + 1, total: lessons.length })}. {t("enr.lessonsDone", { done, total: lessons.length })}
          </p>
          <Meter value={done} max={lessons.length} onBrand />
        </div>
      </div>
      <PageBody>
        <Player key={lesson.id} enrollmentId={enrollmentId} lessonId={lesson.id} title={lesson.title} />
        <nav className="flex flex-wrap justify-between gap-3">
          {prev ? (
            <Link to={`${home}/bai/${prev.id}`} className={buttonClass()}>
              {t("lesson.prev")}
            </Link>
          ) : (
            <span />
          )}
          <Link to={next ? `${home}/bai/${next.id}` : home} className={buttonClass(lessonDone(lesson) ? "cta" : "quiet")}>
            {next ? t("lesson.next") : t("lesson.finish")}
          </Link>
        </nav>
      </PageBody>
    </>
  );
}
