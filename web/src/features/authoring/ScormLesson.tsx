import { mountScorm, type PlayerStatus } from "@lms/scorm-player";
import { useEffect, useRef, useState } from "react";
import { t } from "@/shared/i18n";
import { errorText } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import type { LessonSaver, Snapshot } from "./saver";
import type { ScormRef } from "./types";
import { sendFile } from "./upload";
import { Uploader } from "./Uploader";

/** Chạy thử gói ở tên miền nội dung, cùng trình chạy với người học. Không lưu kết quả. */
export function ScormPreview({ scorm }: { scorm: ScormRef }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<PlayerStatus>("loading");
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (!open || !frame.current) return;
    try {
      const player = mountScorm({
        iframe: frame.current,
        launchUrl: scorm.previewUrl,
        contentOrigin: new URL(scorm.previewUrl).origin,
        state: null,
        save: async (state) => ({ accepted: true, sequence: state.sequence }),
        onStatus: setStatus,
      });
      return () => player.destroy();
    } catch (error) {
      setProblem(errorText(error));
    }
  }, [open, scorm.previewUrl]);

  if (!open)
    return (
      <Button className="justify-self-start" onClick={() => setOpen(true)}>
        {t("scorm.try")}
      </Button>
    );
  return (
    <div className="grid min-w-0 gap-2">
      <p role="status" className="text-table text-muted">
        {t(status === "loading" ? "scorm.loading" : "scorm.noSave")}
      </p>
      {problem && (
        <p role="alert" className="font-semibold text-bad">
          {t("scorm.failed")} {problem}
        </p>
      )}
      <iframe ref={frame} title={t("scorm.frame", { title: scorm.title })} className="h-[70dvh] w-full border border-control bg-paper" />
      <Button className="justify-self-start" onClick={() => setOpen(false)}>
        {t("scorm.close")}
      </Button>
    </div>
  );
}

export function ScormEditor({ saver, snap }: { saver: LessonSaver; snap: Snapshot }) {
  const scorm = snap.lesson.scorm;
  if (!scorm) return null;
  const replace = async (file: File, signal: AbortSignal, onPercent: (n: number) => void) => {
    const made = await sendFile<{ id: string; title: string }>("/scorm/packages", file, "application/zip", signal, onPercent);
    saver.change((c) => ({ ...c, scormPackageId: made.id }));
    await saver.flush();
  };
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <div className="border-l-8 border-brand bg-surface p-3">
        <p className="text-table text-muted">{t("scorm.package")}</p>
        <p className="font-bold break-words">{scorm.title}</p>
      </div>
      <ScormPreview key={scorm.packageId} scorm={scorm} />
      <Uploader kind="scorm" label={t("scorm.replace")} run={replace} />
    </div>
  );
}
