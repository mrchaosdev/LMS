import { mountScorm, type PlayerStatus, type ScormState } from "@lms/scorm-player";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { Button, buttonClass } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { PageBody } from "@/shared/ui/PageBand";
import { lessonDone, orderedLessons } from "./next";
import { OwnLesson } from "./OwnLesson";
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
    <div className="flex min-h-0 flex-1 flex-col">
      {problem && (
        <p role="alert" className="px-4 py-2 font-semibold text-bad">
          {t("lesson.failed")} {problem}
        </p>
      )}
      <div role="status" className={`flex flex-wrap items-center gap-3 px-4 ${bad ? "border-l-8 border-signal bg-paper py-3 font-semibold" : "py-1 text-table text-muted"}`}>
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
      <iframe key={round} ref={frame} title={t("lesson.frame", { title })} className="min-h-96 w-full flex-1 border-t border-line bg-paper" />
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
  if (!lesson)
    return (
      <PageBody>
        <p>{t("lesson.missing")}</p>
        <Link to={home} className={buttonClass("primary", "justify-self-start")}>
          {t("lesson.back")}
        </Link>
      </PageBody>
    );
  const prev = lessons[index - 1];
  const next = lessons[index + 1];
  const done = lessons.filter(lessonDone).length;

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b-4 border-signal bg-brand px-4 py-2 text-paper">
        <Link to={home} className="inline-flex min-h-11 items-center gap-2 underline-offset-4 hover:underline max-sm:mr-auto">
          <ArrowLeft className="size-5" aria-hidden="true" />
          {t("lesson.back")}
        </Link>
        <div className="min-w-0 flex-1 max-sm:order-last max-sm:basis-full">
          <h1 className="font-bold break-words">{lesson.title}</h1>
          <p className="text-table">
            {t("lesson.position", { n: index + 1, total: lessons.length })}. {t("enr.lessonsDone", { done, total: lessons.length })}
          </p>
        </div>
        <nav aria-label={t("lesson.nav")} className="flex items-center gap-3">
          {prev && (
            <Link to={`${home}/bai/${prev.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
              {t("lesson.prev")}
            </Link>
          )}
          <Link to={next ? `${home}/bai/${next.id}` : home} className={lessonDone(lesson) && lesson.scorm ? buttonClass("cta", "max-sm:px-3") : "inline-flex min-h-11 items-center underline underline-offset-4"}>
            {next ? t("lesson.next") : t("lesson.finish")}
          </Link>
        </nav>
      </header>
      {lesson.scorm ? (
        <Player key={lesson.id} enrollmentId={enrollmentId} lessonId={lesson.id} title={lesson.title} />
      ) : (
        <OwnLesson
          key={lesson.id}
          enrollmentId={enrollmentId}
          lessonId={lesson.id}
          next={{ to: next ? `${home}/bai/${next.id}` : home, label: next ? t("lesson.next") : t("lesson.finish") }}
        />
      )}
    </>
  );
}
