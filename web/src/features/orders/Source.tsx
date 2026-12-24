import { ExportButton } from "@/shared/ui/ExportButton";
import { useMutation } from "@tanstack/react-query";
import { useId, useState, type ChangeEvent, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { parseList } from "@/shared/lib/parseList";
import type { ImportPreview } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { TextArea } from "@/shared/ui/TextArea";
import { serverError, type Row } from "./rows";

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

type Props = { orderId: string; excel: boolean; onRows: (rows: Row[]) => void };

/** Bước lấy danh sách: dán chữ hoặc tải file Excel. Cả hai ra cùng một bảng xem trước. */
export function Source({ orderId, excel, onRows }: Props) {
  const id = useId();
  const [, setParams] = useSearchParams();
  const [text, setText] = useState("");
  const [local, setLocal] = useState("");
  const upload = useMutation({
    mutationFn: (file: File) => api<ImportPreview>(`/orders/${orderId}/import-preview`, { method: "POST", body: new Blob([file], { type: XLSX }) }),
    onSuccess: (preview) => {
      if (preview.rows.length === 0) return setLocal(t("assign.emptyFile"));
      onRows(preview.rows.map((r) => ({ line: r.row, email: r.email, fullName: r.fullName, server: serverError(r.error) })));
    },
  });
  const paste = (event: FormEvent) => {
    event.preventDefault();
    const lines = parseList(text);
    if (lines.length) onRows(lines.map(({ line, email, fullName }) => ({ line, email, fullName })));
  };
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setLocal("");
    upload.reset();
    if (!/\.xlsx$/i.test(file.name)) return setLocal(t("assign.notXlsx"));
    if (file.size > 5 * 1024 * 1024) return setLocal(t("assign.tooBig"));
    upload.mutate(file);
  };
  return (
    <div className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4">
      <div role="group" aria-label={t("assign.how")} className="flex flex-wrap gap-2">
        {([false, true] as const).map((v) => (
          <button
            key={String(v)}
            type="button"
            aria-pressed={excel === v}
            onClick={() => setParams(v ? { cach: "excel" } : {}, { replace: true })}
            className="min-h-11 rounded-field border border-control bg-paper px-4 font-semibold hover:bg-selected aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
          >
            {t(v ? "assign.excel" : "assign.paste")}
          </button>
        ))}
      </div>
      {excel ? (
        <div className="grid gap-2">
          <p id={`${id}-rule`}>{t("assign.excelRule")}</p>
          <div className="justify-self-start">
            <ExportButton path="/import-templates/learners.xlsx" fileName="mau-hoc-vien.xlsx" label={t("cls.enroll.template")} />
          </div>
          <label htmlFor={id} className="font-semibold">
            {t("assign.file")}
          </label>
          <input
            id={id}
            type="file"
            accept={`.xlsx,${XLSX}`}
            aria-describedby={`${id}-rule`}
            disabled={upload.isPending}
            onChange={pick}
            className="min-h-11 w-full min-w-0 rounded-field border border-control bg-paper p-2 file:mr-3 file:min-h-11 file:rounded-field file:border-0 file:bg-brand file:px-4 file:font-semibold file:text-paper"
          />
          {upload.isPending && <p role="status">{t("assign.reading")}</p>}
          {(local || upload.error) && (
            <p role="alert" className="font-semibold text-bad">
              {local || errorText(upload.error)}
            </p>
          )}
        </div>
      ) : (
        <form className="grid justify-items-start gap-3" onSubmit={paste}>
          <div className="w-full">
            <TextArea label={t("assign.pasteLabel")} hint={t("assign.pasteHint")} rows={10} spellCheck={false} placeholder={t("assign.example")} value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <Button type="submit" look="primary" disabled={!text.trim()}>
            {t("assign.check")}
          </Button>
        </form>
      )}
    </div>
  );
}
