import { mountScorm, type PlayerStatus, type ScormState } from "@lms/scorm-player";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { Button, buttonClass } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { PageBody } from "@/shared/ui/PageBand";
import { LessonAside } from "./LessonAside";
import { lessonDone, orderedLessons } from "./next";
import { NOTE_FIELD, NotesPanel } from "./NotesPanel";
import { OwnLesson } from "./OwnLesson";
import { enrollmentKey, useEnrollment } from "./queries";
import { Shortcuts } from "./Shortcuts";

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
      <iframe key={round} ref={frame} title={t("lesson.frame", { title })} className="day min-h-[70dvh] w-full flex-1 border-t border-line bg-paper" />
    </div>
  );
}

export function LessonPage() {
  const { enrollmentId = "", lessonId = "" } = useParams();
  const query = useEnrollment(enrollmentId);
  const d = query.data;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [listOpen, setListOpen] = useState(false);
  const focused = params.get("tap") === "1";
  const ids = d ? orderedLessons(d).map((l) => l.id) : [];
  const here = ids.indexOf(lessonId);
  const step = useCallback(
    (to: string | undefined) => to && void navigate({ pathname: `/hoc/${enrollmentId}/bai/${to}`, search: focused ? "?tap=1" : "" }),
    [navigate, enrollmentId, focused],
  );
  const toggleFocus = useCallback(
    () =>
      setParams(
        (now) => {
          const to = new URLSearchParams(now);
          if (to.get("tap")) to.delete("tap");
          else to.set("tap", "1");
          return to;
        },
        { replace: true, preventScrollReset: true },
      ),
    [setParams],
  );
  const writeNote = useCallback(() => {
    if (focused) toggleFocus();
    // Đang tập trung thì ô ghi chú vừa hiện lại, chờ vẽ xong.
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLTextAreaElement>(`#${NOTE_FIELD} textarea`)?.focus()));
  }, [focused, toggleFocus]);
  const nextId = ids[here + 1];
  const prevId = here > 0 ? ids[here - 1] : undefined;
  const goNext = useCallback(() => void step(nextId), [step, nextId]);
  const goPrev = useCallback(() => void step(prevId), [step, prevId]);
  useEffect(() => setListOpen(false), [lessonId]);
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

  const keep = focused ? "?tap=1" : "";

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b-4 border-signal bg-brand px-4 py-2 text-paper">
        <Link to={home} className="inline-flex min-h-11 items-center gap-2 underline-offset-4 hover:underline max-sm:mr-auto">
          <ArrowLeft className="size-5" aria-hidden="true" />
          {t("lesson.back")}
        </Link>
        <div className="min-w-0 flex-1 basis-48 max-sm:order-last max-sm:basis-full">
          <h1 className="font-bold break-words">{lesson.title}</h1>
          <p className="text-table">
            {t("lesson.position", { n: index + 1, total: lessons.length })}. {t("enr.lessonsDone", { done, total: lessons.length })}
          </p>
        </div>
        <Shortcuts next={goNext} prev={goPrev} focus={toggleFocus} note={writeNote} />
        <button type="button" aria-pressed={focused} className="min-h-11 rounded-field border border-paper px-3 aria-pressed:bg-paper aria-pressed:text-ink max-lg:hidden" onClick={toggleFocus}>
          {t("lesson.focus")}
        </button>
        <nav aria-label={t("lesson.nav")} className="flex flex-wrap items-center gap-3">
          {prev && (
            <Link to={`${home}/bai/${prev.id}${keep}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
              {t("lesson.prev")}
            </Link>
          )}
          <Link to={next ? `${home}/bai/${next.id}${keep}` : home} className={lessonDone(lesson) && lesson.scorm ? buttonClass("cta", "max-sm:px-3") : "inline-flex min-h-11 items-center underline underline-offset-4"}>
            {next ? t("lesson.next") : t("lesson.finish")}
          </Link>
        </nav>
      </header>
      <div className={`grid flex-1 grid-cols-[minmax(0,1fr)] content-start items-stretch ${focused ? "" : "lg:grid-cols-[256px_minmax(0,1fr)] xl:grid-cols-[256px_minmax(0,1fr)_320px]"}`}>
        {!focused && (
          <aside className="bg-paper lg:row-span-2 lg:border-r lg:border-line xl:row-span-1">
            <button type="button" aria-expanded={listOpen} className="min-h-11 w-full border-b border-line px-4 text-left font-semibold lg:hidden" onClick={() => setListOpen(!listOpen)}>
              {t("lesson.list")}
            </button>
            <div className={`lg:sticky lg:top-0 lg:max-h-dvh lg:overflow-y-auto ${listOpen ? "" : "max-lg:hidden"}`}>
              <LessonAside lessons={lessons} current={lesson.id} home={home} />
            </div>
          </aside>
        )}
        <div className="flex min-w-0 flex-col">
          {lesson.scorm ? (
            <Player key={lesson.id} enrollmentId={enrollmentId} lessonId={lesson.id} title={lesson.title} />
          ) : (
            <OwnLesson
              key={lesson.id}
              enrollmentId={enrollmentId}
              lessonId={lesson.id}
              next={{ to: next ? `${home}/bai/${next.id}${keep}` : home, label: next ? t("lesson.next") : t("lesson.finish") }}
            />
          )}
        </div>
        {!focused && (
          <aside className="min-w-0 border-t border-line p-4 xl:border-t-0 xl:border-l">
            <div className="mx-auto max-w-[75ch] xl:sticky xl:top-0 xl:max-h-dvh xl:overflow-y-auto">
              {/* Bài SCORM không có khối, nên chỉ ghi chữ, không đánh dấu được. */}
              <NotesPanel key={lesson.id} enrollmentId={enrollmentId} lessonId={lesson.id} canMark={!lesson.scorm} />
            </div>
          </aside>
        )}
      </div>
    </>
  );
}
