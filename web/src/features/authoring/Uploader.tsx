import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { t } from "@/shared/i18n";
import { Button, buttonClass } from "@/shared/ui/Button";
import { trackUpload } from "./store";
import { LIMITS, refuse, uploadError, type UploadKind } from "./upload";

type Props = {
  /** Nút đứng cạnh nút chọn tệp. */
  beside?: ReactNode;
  label: string;
  kind: UploadKind;
  run: (file: File, signal: AbortSignal, onPercent: (n: number) => void) => Promise<void>;
};

/** Một nút chọn tệp: đang gửi thì hiện phần trăm và nút hủy, lỗi thì nói rõ và cho gửi lại. */
export function Uploader({ label, kind, run, beside }: Props) {
  const id = useId();
  const [job, setJob] = useState<{ name: string; percent: number } | null>(null);
  const [problem, setProblem] = useState("");
  const [last, setLast] = useState<File | null>(null);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const start = async (file: File) => {
    const reason = refuse(file, kind);
    setProblem(reason);
    setLast(null);
    if (reason) return;
    const control = (abort.current = new AbortController());
    const release = trackUpload();
    setJob({ name: file.name, percent: 0 });
    try {
      await run(file, control.signal, (percent) => setJob({ name: file.name, percent }));
    } catch (error) {
      if (!control.signal.aborted) {
        setProblem(uploadError(error));
        setLast(file);
      }
    } finally {
      release();
      setJob(null);
    }
  };

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      {job ? (
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1 basis-48">
            <label htmlFor={`${id}-p`} className="block text-table font-semibold break-all">
              {job.percent < 100 ? t("upload.sending", { name: job.name, n: job.percent }) : t("upload.checking", { name: job.name })}
            </label>
            <progress id={`${id}-p`} className="h-3 w-full accent-brand" max={100} value={job.percent} />
          </div>
          <Button onClick={() => abort.current?.abort()}>{t("upload.cancel")}</Button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <label className={buttonClass("quiet", "cursor-pointer justify-self-start has-focus-visible:bg-selected has-focus-visible:underline")}>
            {label}
            <input
              type="file"
              className="sr-only"
              accept={LIMITS[kind].accept}
              aria-describedby={`${id}-limit`}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void start(file);
              }}
            />
          </label>
          {beside}
        </div>
      )}
      <p id={`${id}-limit`} className="text-table text-muted">
        {t("upload.limit", { types: LIMITS[kind].accept.replaceAll(",", ", "), mb: LIMITS[kind].mb })}
      </p>
      {problem && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border-l-8 border-bad pl-3">
          <p className="min-w-0 font-semibold break-words text-bad">{problem}</p>
          {last && <Button onClick={() => void start(last)}>{t("common.retry")}</Button>}
        </div>
      )}
    </div>
  );
}
