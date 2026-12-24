import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { Select } from "@/shared/ui/Select";
import { focusIfLost, keepFocus } from "./keepFocus";
import { versionKey, type Criterion, type CriterionKind, type Version } from "./types";

const KINDS: CriterionKind[] = ["lessons", "attendance", "practical", "exam", "assignment", "manual"];
type Row = Criterion & { key: string };
const rowsOf = (items: Criterion[]): Row[] => items.map((c) => ({ ...c, key: c.id ?? crypto.randomUUID() }));
/** Đúng các trường máy chủ nhận cho từng loại. */
const input = ({ id, label, kind, required, minPercent, examId, assignmentId }: Criterion) => ({
  ...(id ? { id } : {}),
  label: label.trim(),
  kind,
  required,
  ...(kind === "attendance" && minPercent ? { minPercent } : {}),
  ...(kind === "exam" && examId ? { examId } : {}),
  ...(kind === "assignment" && assignmentId ? { assignmentId } : {}),
});

/** Điều kiện để được công bố đạt. Lưu cả danh sách một lần, bằng nút. */
export function CriteriaTab({ version, onDirty }: { version: Version; onDirty: (dirty: boolean) => void }) {
  const client = useQueryClient();
  const editable = version.can.edit;
  const [rows, setRows] = useState<Row[]>(() => rowsOf(version.criteria));
  const [dirty, setDirty] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const write = (next: Row[]) => {
    setRows(next);
    setDirty(true);
  };
  const set = (key: string, patch: Partial<Criterion>) => write(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const save = useMutation({
    mutationFn: () => api<Version>(`/course-versions/${version.id}/criteria`, { method: "PUT", body: { rowVersion: version.rowVersion, items: rows.map(input) } }),
    onSuccess: (saved) => {
      client.setQueryData(versionKey(version.id), saved);
      setRows(rowsOf(saved.criteria));
      setDirty(false);
      focusIfLost(status.current);
    },
    onError: (e) => {
      // Mục lục vừa đổi: lấy `rowVersion` mới, giữ nguyên chữ đang nhập.
      if (e instanceof ApiError && e.status === 409) void client.invalidateQueries({ queryKey: versionKey(version.id) });
    },
  });
  const move = (i: number, by: number, button: HTMLButtonElement) => {
    keepFocus(button);
    const next = [...rows];
    const [row] = next.splice(i, 1);
    next.splice(i + by, 0, row!);
    write(next);
  };
  const taken = (kind: CriterionKind, key: string) => (kind === "lessons" || kind === "attendance") && rows.some((r) => r.kind === kind && r.key !== key);
  const wrong = (r: Row) => (!r.label.trim() ? "crit2.needLabel" : r.kind === "exam" && !version.exams.some((e) => e.id === r.examId) ? "crit2.needExam" : r.kind === "assignment" && !version.assignments.some((a) => a.id === r.assignmentId) ? "crit2.needAssignment" : null);
  const valid = rows.every((r) => !wrong(r));
  const add = () => {
    const kind: CriterionKind = rows.some((r) => r.kind === "lessons") ? "manual" : "lessons";
    write([...rows, { key: crypto.randomUUID(), label: kind === "lessons" ? t("crit2.defaultLessons") : "", kind, required: true, minPercent: null, examId: null, assignmentId: null }]);
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (valid && !save.isPending) save.mutate();
  };

  return (
    <form onSubmit={send}>
      {/* Lưu xong điều kiện mới có mã, nên không cho sửa trong lúc đang lưu. */}
      <fieldset disabled={save.isPending} className="mx-auto grid w-full max-w-[80ch] min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <h2 className="text-section font-bold">{t("crit2.title")}</h2>
        <p className="text-muted">{t("crit2.hint")}</p>
      </div>
      {rows.length === 0 && <p className="font-semibold">{t(editable ? "crit2.empty" : "crit2.emptyLocked")}</p>}
      {rows.map((r, i) => (
        <fieldset key={r.key} disabled={!editable} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 border-l-4 border-brand bg-paper p-3">
          <legend className="sr-only">{t("crit2.nth", { n: i + 1 })}</legend>
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Field label={t("crit2.label", { n: i + 1 })} maxLength={200} value={r.label} onChange={(e) => set(r.key, { label: e.target.value })} />
            <Select
              label={t("crit2.kind")}
              value={r.kind}
              onChange={(e) => set(r.key, { kind: e.target.value as CriterionKind })}
              options={KINDS.filter((k) => !taken(k, r.key)).map((k): [string, string] => [k, t(`crit2.kind.${k}`)])}
            />
          </div>
          {r.kind === "attendance" && (
            <Field
              label={t("crit2.minPercent")}
              inputMode="numeric"
              value={r.minPercent ?? ""}
              onChange={(e) => {
                const n = Math.min(100, Number(e.target.value.replace(/\D/g, "")));
                set(r.key, { minPercent: n || null });
              }}
            />
          )}
          {r.kind === "exam" &&
            (version.exams.length === 0 ? (
              <p className="font-semibold text-wait">{t("crit2.noExam")}</p>
            ) : (
              <Select label={t("crit2.exam")} value={r.examId ?? ""} onChange={(e) => set(r.key, { examId: e.target.value || null })} options={[["", t("crit2.pickExam")], ...version.exams.map((x): [string, string] => [x.id, x.title])]} />
            ))}
          {r.kind === "assignment" &&
            (version.assignments.length === 0 ? (
              <p className="font-semibold text-wait">{t("crit2.noAssignment")}</p>
            ) : (
              <Select label={t("crit2.assignment")} value={r.assignmentId ?? ""} onChange={(e) => set(r.key, { assignmentId: e.target.value || null })} options={[["", t("crit2.pickAssignment")], ...version.assignments.map((x): [string, string] => [x.id, x.title])]} />
            ))}
          {editable && wrong(r) && <p className="text-table font-semibold text-wait">{t(wrong(r)!)}</p>}
          <div className="flex flex-wrap items-center gap-2">
            <label className="mr-auto flex min-h-11 items-center gap-3">
              <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={r.required} onChange={(e) => set(r.key, { required: e.target.checked })} />
              {t("crit2.required")}
            </label>
            {editable && (
              <>
                <Button disabled={i === 0} aria-label={t("crit2.up", { n: i + 1 })} onClick={(e) => move(i, -1, e.currentTarget)}>
                  {t("block.up")}
                </Button>
                <Button disabled={i === rows.length - 1} aria-label={t("crit2.down", { n: i + 1 })} onClick={(e) => move(i, 1, e.currentTarget)}>
                  {t("block.down")}
                </Button>
                <Button aria-label={t("crit2.remove", { n: i + 1 })} onClick={() => write(rows.filter((x) => x.key !== r.key))}>
                  {t("block.remove")}
                </Button>
              </>
            )}
          </div>
        </fieldset>
      ))}
      {save.error && (
        <p role="alert" className="border-l-8 border-bad pl-3 font-semibold text-bad">
          {errorText(save.error)} {Object.values(save.error instanceof ApiError ? save.error.fields : {}).join(" ")}
        </p>
      )}
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          {rows.length < 30 && <Button onClick={add}>{t("crit2.add")}</Button>}
          <Button type="submit" look="primary" disabled={!dirty || !valid || save.isPending}>
            {t("crit2.save")}
          </Button>
          <p ref={status} tabIndex={-1} role="status" className="text-table">
            {save.isPending ? t("save.saving") : dirty ? t("saveLine.waiting") : save.isSuccess ? t("crit2.saved") : ""}
          </p>
        </div>
      )}
      </fieldset>
    </form>
  );
}
