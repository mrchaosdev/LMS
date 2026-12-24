import { useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { Pager } from "@/shared/ui/Pager";
import type { Checked, Row } from "./rows";

type Props = { rows: Checked[]; onSave: (row: Row) => void; onRemove: (line: number) => void };

function Editor({ row, onSave, onCancel }: { row: Checked; onSave: (row: Row) => void; onCancel: () => void }) {
  const [email, setEmail] = useState(row.email);
  const [fullName, setFullName] = useState(row.fullName);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSave({ line: row.line, email: email.trim(), fullName: fullName.trim() });
  };
  return (
    <form className="grid grid-cols-[minmax(0,1fr)] gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end" onSubmit={submit} noValidate>
      <Field label={t("assign.email")} type="email" autoFocus maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
      <Field label={t("assign.name")} maxLength={200} value={fullName} onChange={(e) => setFullName(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" look="primary">
          {t("assign.saveRow")}
        </Button>
        <Button onClick={onCancel}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}

/** Xem từng dòng trước khi mời. Phân trang để 5.000 dòng vẫn nhẹ. */
export function PreviewList({ rows, onSave, onRemove }: Props) {
  const [onlyBad, setOnlyBad] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editing, setEditing] = useState<number | null>(null);
  const bad = rows.filter((r) => r.error).length;
  const filtering = onlyBad && bad > 0;
  const shown = filtering ? rows.filter((r) => r.error || r.line === editing) : rows;
  const current = Math.min(page, Math.max(1, Math.ceil(shown.length / pageSize)));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <label className="flex min-h-11 items-center gap-2 font-semibold">
        <input
          type="checkbox"
          className="size-5 flex-none"
          checked={filtering}
          disabled={bad === 0}
          onChange={(e) => {
            setOnlyBad(e.target.checked);
            setPage(1);
          }}
        />
        {t("assign.onlyBad", { n: bad })}
      </label>
      <ul className="border-t-2 border-ink bg-paper">
        {shown.slice((current - 1) * pageSize, current * pageSize).map((r) => (
          <li key={r.line} className={`border-b border-line px-3 py-2 ${r.error ? "border-l-8 border-l-bad" : ""}`}>
            {editing === r.line ? (
              <Editor
                row={r}
                onCancel={() => setEditing(null)}
                onSave={(row) => {
                  setEditing(null);
                  onSave(row);
                }}
              />
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)] gap-x-4 gap-y-1 md:grid-cols-[6rem_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center">
                <span className="text-table text-muted">{t("assign.line", { n: r.line })}</span>
                <span className="break-all">{r.email || <span className="text-muted">{t("assign.noValue")}</span>}</span>
                <span className="break-words">{r.fullName || <span className="text-muted">{t("assign.noValue")}</span>}</span>
                <span className="flex flex-wrap gap-2">
                  <Button aria-label={t("assign.editLine", { n: r.line })} onClick={() => setEditing(r.line)}>
                    {t("assign.edit")}
                  </Button>
                  <Button aria-label={t("assign.removeLine", { n: r.line })} onClick={() => onRemove(r.line)}>
                    {t("assign.remove")}
                  </Button>
                </span>
                {r.error && <span className="text-table font-semibold break-words text-bad md:col-start-2 md:col-end-[-1]">{r.error}</span>}
              </div>
            )}
          </li>
        ))}
      </ul>
      <Pager
        list={{
          total: shown.length,
          page: current,
          pageSize,
          stale: false,
          setPage,
          setPageSize: (n) => {
            setPageSize(n);
            setPage(1);
          },
        }}
      />
    </div>
  );
}
