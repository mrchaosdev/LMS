import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useBlocker, useParams, useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { CheckPanel } from "./CheckPanel";
import { Comments } from "./Comments";
import { Drawer } from "./Drawer";
import { LessonArea, type View } from "./LessonArea";
import { LockedNote, WithdrawButton } from "./Locked";
import { Outline } from "./Outline";
import { useOutlineActions } from "./outlineActions";
import { anyStuck, anyUnsaved, flushAll, isUploading, useWork } from "./store";
import { versionKey, type Version } from "./types";

/** Các thẻ của bàn soạn. Gói 3.8 thêm "Bài thi", "Điều kiện", "So với bản cũ" vào đây. */
const TABS = ["noi-dung", "kiem"] as const;
type Tab = (typeof TABS)[number];

/** Cảnh báo khi rời trang mà còn chữ hoặc tệp chưa tới máy chủ. */
function useLeaveGuard() {
  useWork();
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    const leaving = currentLocation.pathname !== nextLocation.pathname;
    const bai = (search: string) => new URLSearchParams(search).get("bai");
    if (isUploading()) return leaving || bai(currentLocation.search) !== bai(nextLocation.search);
    return leaving && anyStuck();
  });
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (anyUnsaved() || isUploading()) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      // Rời bàn soạn thì gửi luôn, không chờ hết nhịp.
      void flushAll();
    };
  }, []);
  return blocker;
}

function Desk({ version }: { version: Version }) {
  const [params, setParams] = useSearchParams();
  const [drawer, setDrawer] = useState<"outline" | "props" | null>(null);
  const [jump, setJump] = useState("");
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const tab: Tab = TABS.find((x) => x === params.get("tab")) ?? "noi-dung";
  const view: View = params.get("xem") === "dt" ? "phone" : params.get("xem") ? "preview" : "edit";
  const all = version.chapters.flatMap((c) => c.lessons);
  const asked = params.get("bai");
  const current = all.find((l) => l.id === asked)?.id ?? all[0]?.id ?? "";
  const blocker = useLeaveGuard();

  const write = useCallback(
    (changes: Record<string, string | null>, replace = false) =>
      setParams(
        (now) => {
          const next = new URLSearchParams(now);
          Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
          return next;
        },
        { replace, preventScrollReset: true },
      ),
    [setParams],
  );
  const open = useCallback(
    (lessonId: string) => {
      setDrawer(null);
      write({ bai: lessonId || null, tab: null });
    },
    [write],
  );
  const actions = useOutlineActions(version, open);
  const clearJump = useCallback(() => setJump(""), []);
  const rename = () => {
    setDrawer(null);
    write({ xem: null }, true);
    // Chờ ngăn đóng và trả tiêu điểm xong rồi mới đưa về ô tên.
    setTimeout(() => {
      titleRef.current?.focus();
      titleRef.current?.select();
    }, 250);
  };

  const outline = <Outline version={version} current={current} actions={actions} onOpen={open} onRename={rename} />;
  const panel = (content: React.ReactNode) => (
    <>
      <aside aria-label={t("editor.props")} className="hidden min-w-0 content-start lg:grid">
        {content}
      </aside>
      <Drawer open={drawer === "props"} onClose={() => setDrawer(null)} title={t("editor.props")} side="right">
        {content}
      </Drawer>
    </>
  );

  return (
    <>
      <PageBand
        title={version.course.title}
        lead={t("editor.versionLine", { n: version.number, status: t(`version.status.${version.status}`) })}
        back={{ to: `/khoa/${version.course.id}`, label: t("editor.back") }}
        {...(version.can.withdraw ? { aside: <WithdrawButton version={version} /> } : {})}
      />
      <PageBody>
        <LockedNote version={version} />
        {version.status === "draft" && version.openComments > 0 && tab !== "kiem" && <Comments banner versionId={version.id} onAll={() => write({ tab: "kiem" })} />}
        <div role="group" aria-label={t("editor.tabs")} className="flex flex-wrap gap-1 border-b-2 border-ink">
          {TABS.map((x) => (
            <button
              key={x}
              type="button"
              aria-current={tab === x ? "page" : undefined}
              className="min-h-11 rounded-t-field px-4 font-semibold hover:bg-selected aria-[current=page]:bg-ink aria-[current=page]:text-paper"
              onClick={() => write({ tab: x === "noi-dung" ? null : x })}
            >
              {t(x === "kiem" ? (version.can.edit ? "editor.tab.check" : "editor.tab.review") : "editor.tab.content")}
              {x === "kiem" && version.openComments > 0 && ` (${version.openComments})`}
            </button>
          ))}
        </div>
        {tab === "kiem" ? (
          <CheckPanel
            version={version}
            onJump={(lessonId, blockId) => {
              write({ bai: lessonId, tab: null, xem: null });
              setJump(blockId ?? "");
            }}
          />
        ) : (
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[240px_minmax(0,1fr)_240px] xl:grid-cols-[280px_minmax(0,1fr)_288px]">
            <div className="hidden min-w-0 lg:block">{outline}</div>
            {current ? (
              <LessonArea
                version={version}
                lessonId={current}
                view={view}
                onView={(v) => write({ xem: v === "edit" ? null : v === "phone" ? "dt" : "1" }, true)}
                onOpen={open}
                jump={jump}
                onJumped={clearJump}
                titleRef={titleRef}
                onOutline={() => setDrawer("outline")}
                onProps={() => setDrawer("props")}
                panel={panel}
              />
            ) : (
              <div className="grid justify-items-start gap-3 lg:col-span-2">
                <p className="text-section font-bold">{t("editor.noLessons")}</p>
                <p className="text-muted">{t(version.can.edit ? "editor.noLessonsHint" : "outline.emptyLocked")}</p>
                <Button className="lg:hidden" onClick={() => setDrawer("outline")}>
                  {t("outline.title")}
                </Button>
              </div>
            )}
          </div>
        )}
      </PageBody>
      <Drawer open={drawer === "outline"} onClose={() => setDrawer(null)} title={t("outline.title")} side="left">
        {outline}
      </Drawer>
      <Dialog open={blocker.state === "blocked"} onClose={() => blocker.reset?.()} title={t("leave.title")} description={t(isUploading() ? "leave.upload" : "leave.unsaved")}>
        <div className="flex flex-wrap gap-2">
          <Button look="primary" onClick={() => blocker.reset?.()}>
            {t("leave.stay")}
          </Button>
          <Button onClick={() => blocker.proceed?.()}>{t("leave.go")}</Button>
        </div>
      </Dialog>
    </>
  );
}

export function EditorPage() {
  const { versionId = "" } = useParams();
  const query = useQuery({ queryKey: versionKey(versionId), queryFn: ({ signal }) => api<Version>(`/course-versions/${versionId}`, { signal }) });
  if (!query.data) return <PageBody>{query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={6} />}</PageBody>;
  return <Desk key={versionId} version={query.data} />;
}
