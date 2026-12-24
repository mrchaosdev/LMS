import { formatTime, t } from "@/shared/i18n";
import { Button } from "@/shared/ui/Button";
import type { LessonSaver, Snapshot } from "./saver";

/** Trạng thái tự lưu. Luôn là chữ, kèm thời điểm khi đã lưu. */
export function SaveLine({ saver, snap }: { saver: LessonSaver; snap: Snapshot }) {
  const { status, savedAt } = snap;
  const bad = status === "retry" || status === "invalid" || status === "conflict" || status === "locked" || snap.unkept;
  const text =
    status === "saving" ? t("save.saving")
    : status === "dirty" ? t("saveLine.waiting")
    : status === "retry" ? t("saveLine.retry")
    : status === "conflict" ? t("saveLine.conflict")
    : status === "locked" ? t("saveLine.locked")
    : status === "invalid" ? (snap.problem === "title" ? t("saveLine.noTitle") : t("saveLine.invalid", { why: snap.problem }))
    : savedAt ? t("save.saved", { time: formatTime(savedAt) })
    : t("saveLine.clean");
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <p role="status" className={`min-w-0 break-words ${bad ? "border-l-8 border-signal pl-2 font-semibold" : "text-table text-muted"}`}>
        {text}
        {snap.unkept && ` ${t("saveLine.unkept")}`}
      </p>
      {status === "retry" && <Button onClick={() => void saver.flush()}>{t("saveLine.now")}</Button>}
    </div>
  );
}
