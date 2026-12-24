import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState, type ChangeEvent } from "react";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import { sendFile, uploadError } from "@/shared/lib/upload";
import { Button } from "@/shared/ui/Button";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { ExportButton } from "@/shared/ui/ExportButton";
import type { QuestionInput } from "./types";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
type Preview = { rows: { row: number; question: QuestionInput | null; error: string | null }[]; valid: number; invalid: number };

/** Nhập câu hỏi từ Excel: tải mẫu, xem trước, lỗi theo dòng, rồi mới ghi. */
export function QuestionImport({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const client = useQueryClient();
  const id = useId();
  const [local, setLocal] = useState("");
  // Bấm lại cùng một bản xem trước thì máy chủ không ghi hai lần.
  const key = useRef("");
  const preview = useMutation({
    mutationFn: (file: File) => sendFile<Preview>(`/courses/${courseId}/questions/import-preview`, file, XLSX, new AbortController().signal, () => {}),
    onSuccess: () => {
      key.current = crypto.randomUUID();
    },
  });
  const good = preview.data?.rows.flatMap((r) => (r.question && !r.error ? [r.question] : [])) ?? [];
  const add = useMutation({
    mutationFn: () => api<{ added: number }>(`/courses/${courseId}/questions/import`, { method: "POST", body: { questions: good }, idempotencyKey: key.current }),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["questions", courseId] }),
  });
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    add.reset();
    preview.reset();
    if (file.size > 5 * 1024 * 1024) return setLocal(t("qimport.tooBig"));
    setLocal("");
    preview.mutate(file);
  };
  if (add.data)
    return (
      <div className="grid gap-3">
        <p role="status" className="font-semibold text-ok">
          {t("qimport.done", { n: add.data.added })}
        </p>
        <Button onClick={onClose}>{t("common.close")}</Button>
      </div>
    );
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <ExportButton path="/import-templates/questions.xlsx" fileName="mau-cau-hoi.xlsx" label={t("qimport.template")} />
      <label htmlFor={id} className="font-semibold">
        {t("qimport.file")}
      </label>
      <input
        id={id}
        type="file"
        accept={`.xlsx,${XLSX}`}
        disabled={preview.isPending}
        onChange={pick}
        className="min-h-11 w-full min-w-0 rounded-field border border-control bg-paper p-2 file:mr-3 file:min-h-11 file:rounded-field file:border-0 file:bg-brand file:px-4 file:font-semibold file:text-paper"
      />
      {preview.isPending && <p role="status">{t("assign.reading")}</p>}
      {(local || preview.error) && (
        <p role="alert" className="font-semibold text-bad">
          {local || uploadError(preview.error)}
        </p>
      )}
      {preview.data && (
        <>
          <p role="status" className="font-bold">
            {t("qimport.summary", { valid: preview.data.valid, invalid: preview.data.invalid })}
          </p>
          <ol className="max-h-80 overflow-y-auto border-t-2 border-ink">
            {preview.data.rows.map((r) => (
              <li key={r.row} className={`border-b border-line py-2 pl-3 break-words ${r.error ? "border-l-8 border-l-bad" : ""}`}>
                <b>{t("qimport.row", { n: r.row })}</b>
                {r.error ? <span className="block font-semibold text-bad">{r.error}</span> : <span className="block">{r.question?.text.slice(0, 200)}</span>}
              </li>
            ))}
          </ol>
          {preview.data.invalid > 0 && good.length > 0 && <p className="text-table">{t("qimport.skip", { n: preview.data.invalid })}</p>}
          <ErrorLine error={add.error} />
          <Button look="primary" disabled={good.length === 0 || add.isPending} onClick={() => add.mutate()}>
            {t("qimport.add", { n: good.length })}
          </Button>
        </>
      )}
    </div>
  );
}
