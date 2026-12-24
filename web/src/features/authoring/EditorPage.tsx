import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useBlocker, useParams, useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { PageBody } from "@/shared/ui/PageBand";
import { AssignmentsTab } from "./AssignmentsTab";
import { CheckPanel } from "./CheckPanel";
import { CompareTab } from "./CompareTab";
import { CriteriaTab } from "./CriteriaTab";
import { Drawer } from "./Drawer";
import { ExamsTab } from "./ExamsTab";
import { LessonArea, type View } from "./LessonArea";
import { LockedNote, WithdrawButton } from "./Locked";
import { Outline } from "./Outline";
import { useOutlineActions } from "./outlineActions";
import { anyStuck, anyUnsaved, flushAll, isUploading, useWork } from "./store";
import { versionKey, type Version } from "./types";

/** Các thẻ của bàn soạn. */
const TABS = ["noi-dung", "bai-thi", "bai-nop", "dieu-kien", "so-sanh", "kiem"] as const;
type Tab = (typeof TABS)[number];

/** Cảnh báo khi rời trang mà còn chữ hoặc tệp chưa tới máy chủ, hay đề và điều kiện chưa bấm lưu. */
function useLeaveGuard(formDirty: boolean) {
  useWork();
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    const leaving = currentLocation.pathname !== nextLocation.pathname;
    const part = (search: string, name: string) => new URLSearchParams(search).get(name);
    const moved = (name: string) => part(currentLocation.search, name) !== part(nextLocation.search, name);
    if (formDirty && (leaving || moved("tab") || moved("de"))) return true;
    if (isUploading()) return leaving || moved("bai");
    return leaving && anyStuck();
  });
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (anyUnsaved() || isUploading() || formDirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [formDirty]);
  // Rời bàn soạn thì gửi luôn, không chờ hết nhịp.
  useEffect(() => () => void flushAll(), []);
  return blocker;
}

/** Đầu trang thấp: bài phải hiện sớm. */
function Header({ version }: { version: Version }) {
  const reviewing = version.can.review && !version.can.withdraw;
  return (
    <div className="border-b-6 border-signal bg-brand text-paper">
      <div className="mx-auto flex max-w-[1328px] flex-wrap items-center gap-x-4 px-4 py-1">
        <Link to={reviewing ? "/duyet" : `/khoa/${version.course.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
          {t(reviewing ? "review.back" : "editor.back")}
        </Link>
        <h1 className="min-w-0 flex-1 basis-60 text-section break-words max-sm:order-last max-sm:basis-full max-sm:pb-1 max-sm:text-body">{version.course.title}</h1>
        <p className="ml-auto text-table font-semibold">{t("editor.versionLine", { n: version.number, status: t(`version.status.${version.status}`) })}</p>
        {version.can.withdraw && <WithdrawButton version={version} />}
      </div>
    </div>
  );
}

function Desk({ version }: { version: Version }) {
  const [params, setParams] = useSearchParams();
  const [drawer, setDrawer] = useState<"outline" | "props" | null>(null);
  const [jump, setJump] = useState("");
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const [formDirty, setFormDirty] = useState(false);
  const tab: Tab = TABS.find((x) => x === params.get("tab")) ?? "noi-dung";
  const view: View = params.get("xem") === "dt" ? "phone" : params.get("xem") ? "preview" : "edit";
  const all = version.chapters.flatMap((c) => c.lessons);
  const asked = params.get("bai");
  const current = all.find((l) => l.id === asked)?.id ?? all[0]?.id ?? "";
  const blocker = useLeaveGuard(formDirty);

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

  const label = (x: Tab) =>
    x === "noi-dung" ? t("editor.tab.content")
    : x === "bai-thi" ? t("editor.tab.exams")
    : x === "bai-nop" ? t("editor.tab.assignments")
    : x === "dieu-kien" ? t("editor.tab.criteria")
    : x === "so-sanh" ? t("editor.tab.compare")
    : `${t(version.can.review ? "editor.tab.decide" : version.can.edit ? "editor.tab.check" : "editor.tab.review")}${version.openComments > 0 ? ` (${version.openComments})` : ""}`;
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
      <Header version={version} />
      <div className="mx-auto grid max-w-[1328px] grid-cols-[minmax(0,1fr)] gap-3 px-4 py-3">
        <LockedNote version={version} />
        {version.status === "draft" && version.openComments > 0 && tab !== "kiem" && (
          <div role="status" className="flex flex-wrap items-center gap-x-3 border-l-8 border-signal bg-paper px-3">
            <p className="font-semibold">{t("comments.banner", { n: version.openComments })}</p>
            <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => write({ tab: "kiem" })}>
              {t("comments.open")}
            </button>
          </div>
        )}
        <label className="flex flex-wrap items-center gap-2 sm:hidden">
          <span className="font-semibold">{t("editor.tabs")}</span>
          <select className="min-h-11 min-w-0 flex-1 basis-44 rounded-field border border-control bg-paper px-2" value={tab} onChange={(e) => write({ tab: e.target.value === "noi-dung" ? null : e.target.value, de: null })}>
            {TABS.map((x) => (
              <option key={x} value={x}>
                {label(x)}
              </option>
            ))}
          </select>
        </label>
        <div role="group" aria-label={t("editor.tabs")} className="flex flex-wrap gap-1 border-b-2 border-ink max-sm:hidden">
          {TABS.map((x) => (
            <button
              key={x}
              type="button"
              aria-current={tab === x ? "page" : undefined}
              className="min-h-11 rounded-t-field px-4 font-semibold hover:bg-selected aria-[current=page]:bg-ink aria-[current=page]:text-paper"
              onClick={() => write({ tab: x === "noi-dung" ? null : x, de: null })}
            >
              {label(x)}
            </button>
          ))}
        </div>
        {tab === "bai-thi" ? (
          <ExamsTab version={version} onDirty={setFormDirty} />
        ) : tab === "bai-nop" ? (
          <AssignmentsTab version={version} onDirty={setFormDirty} />
        ) : tab === "dieu-kien" ? (
          <CriteriaTab version={version} onDirty={setFormDirty} />
        ) : tab === "so-sanh" ? (
          <CompareTab version={version} onLesson={open} />
        ) : tab === "kiem" ? (
          <CheckPanel
            version={version}
            onJump={(lessonId, blockId) => {
              write({ bai: lessonId, tab: null, xem: null });
              setJump(blockId ?? "");
            }}
            onTab={(to, de) => write({ tab: to, de: de ?? null })}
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
      </div>
      <Drawer open={drawer === "outline"} onClose={() => setDrawer(null)} title={t("outline.title")} side="left">
        {outline}
      </Drawer>
      <Dialog open={blocker.state === "blocked"} onClose={() => blocker.reset?.()} title={t("leave.title")} description={t(isUploading() ? "leave.upload" : formDirty ? "leave.form" : "leave.unsaved")}>
        <div className="flex flex-wrap gap-2">
          <Button look="primary" onClick={() => blocker.reset?.()}>
            {t("leave.stay")}
          </Button>
          <Button
            onClick={() => {
              setFormDirty(false);
              blocker.proceed?.();
            }}
          >{t("leave.go")}</Button>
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
