import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, ApiError } from "@/shared/lib/api";
import { RichText } from "@/shared/lesson/RichText";
import { Button } from "@/shared/ui/Button";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { Field } from "@/shared/ui/Field";
import { FileLinks } from "@/shared/ui/FileLinks";
import { AssetField } from "./AssetField";
import { RubricEditor } from "./RubricEditor";
import { TextEditor } from "./TextEditor";
import { versionKey, type AssignmentDraft, type Version } from "./types";

const inRange = (text: string, min: number, max: number) => {
  const n = Number(text);
  return text !== "" && Number.isInteger(n) && n >= min && n <= max;
};

type Props = { version: Version; item: AssignmentDraft; onDirty: (dirty: boolean) => void; onClose: () => void; onReload: () => void };

export function AssignmentForm({ version, item, onDirty, onClose, onReload }: Props) {
  const client = useQueryClient();
  const editable = version.can.edit;
  const [data, setData] = useState(() => ({
    title: item.title,
    instructions: item.instructions,
    template: item.template,
    rubric: item.rubric.map((r) => ({ ...r, pointsText: String(r.maxPoints) })),
    pass: String(item.passPercent),
    attempts: String(item.maxSubmissions),
    due: item.dueDays === null ? "" : String(item.dueDays),
    peers: String(item.peerReviews),
  }));
  const [dirty, setDirty] = useState(false);
  const [removing, setRemoving] = useState(false);
  const latest = useRef(data);
  const rowVersion = useRef(item.rowVersion);
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);
  const set = (patch: Partial<typeof data>) => {
    latest.current = { ...latest.current, ...patch };
    setData(latest.current);
    setDirty(true);
  };
  const save = useMutation({
    mutationFn: (sent: typeof data) =>
      api<AssignmentDraft>(`/assignments/${item.id}`, {
        method: "PUT",
        body: {
          rowVersion: rowVersion.current,
          title: sent.title.trim(),
          instructions: sent.instructions,
          templateId: sent.template?.id ?? null,
          rubric: sent.rubric.map((r) => ({ id: r.id, label: r.label.trim(), maxPoints: Number(r.pointsText), hint: r.hint.trim() })),
          passPercent: Number(sent.pass),
          maxSubmissions: Number(sent.attempts),
          dueDays: sent.due === "" ? null : Number(sent.due),
          peerReviews: Number(sent.peers),
        },
      }),
    onSuccess: (saved, sent) => {
      rowVersion.current = saved.rowVersion;
      client.setQueryData(["assignment", item.id], saved);
      if (latest.current === sent) setDirty(false);
      void client.invalidateQueries({ queryKey: versionKey(version.id) });
    },
  });
  // Người khác vừa lưu: lấy số hiệu mới rồi lưu đè, chữ đang nhập không mất.
  const overwrite = useMutation({
    mutationFn: () => api<AssignmentDraft>(`/assignments/${item.id}`),
    onSuccess: (now) => {
      rowVersion.current = now.rowVersion;
      save.mutate(latest.current);
    },
  });
  const remove = useMutation({
    mutationFn: () => api(`/assignments/${item.id}`, { method: "DELETE" }),
    onSuccess: async () => {
      setDirty(false);
      await client.invalidateQueries({ queryKey: versionKey(version.id) });
      onClose();
    },
  });
  const valid =
    data.title.trim() !== "" &&
    inRange(data.pass, 1, 100) &&
    inRange(data.attempts, 1, 20) &&
    (data.due === "" || inRange(data.due, 1, 1095)) &&
    inRange(data.peers, 0, 5) &&
    data.rubric.every((r) => r.label.trim() !== "" && inRange(r.pointsText, 1, 100));
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (valid && !save.isPending) save.mutate(latest.current);
  };
  const conflict = save.error instanceof ApiError && save.error.title === "conflict";
  const fields = save.error instanceof ApiError ? Object.values(save.error.fields).join(" ") : "";
  const number = (key: "pass" | "attempts" | "due" | "peers", min: number, max: number, hint?: string) => (
    <Field
      label={t(`asg.${key}`)}
      {...(hint ? { hint } : {})}
      inputMode="numeric"
      value={data[key]}
      disabled={!editable}
      error={(key === "due" && data.due === "") || inRange(data[key], min, max) ? undefined : t("asg.range", { min, max })}
      onChange={(e) => set({ [key]: e.target.value.replace(/\D/g, "") })}
    />
  );
  const usedBy = version.criteria.find((c) => c.assignmentId === item.id);

  return (
    <form className="grid max-w-[80ch] min-w-0 grid-cols-[minmax(0,1fr)] gap-4 bg-paper p-3" onSubmit={send}>
      <Field label={t("asg.title")} maxLength={200} value={data.title} disabled={!editable} onChange={(e) => set({ title: e.target.value })} />
      <div className="grid gap-1">
        <p className="font-semibold">{t("asg.instructions")}</p>
        {editable ? (
          <div className="border border-control">
            <TextEditor label={t("asg.instructions")} doc={item.instructions} onChange={(instructions) => set({ instructions })} />
          </div>
        ) : (
          <RichText doc={data.instructions} />
        )}
      </div>
      {editable ? (
        <AssetField label={t("asg.template")} courseId={version.course.id} kind="document" asset={data.template ?? undefined} onPick={(template) => set({ template })} />
      ) : data.template ? (
        <FileLinks files={[data.template]} />
      ) : null}
      <RubricEditor rows={data.rubric} editable={editable} onChange={(rubric) => set({ rubric })} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 sm:grid-cols-2">
        {number("pass", 1, 100)}
        {number("attempts", 1, 20)}
        {number("due", 1, 1095, t("asg.dueHint"))}
        {number("peers", 0, 5, t("asg.peersHint"))}
      </div>
      {conflict ? (
        <div role="alert" className="grid justify-items-start gap-2 border-l-8 border-signal pl-3">
          <p className="font-semibold">{t("asg.conflict")}</p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={overwrite.isPending} onClick={() => overwrite.mutate()}>
              {t("asg.overwrite")}
            </Button>
            <Button onClick={onReload}>{t("asg.reload")}</Button>
          </div>
        </div>
      ) : (
        <ErrorLine error={save.error ?? overwrite.error} />
      )}
      {fields && <p className="text-table font-semibold text-bad">{fields}</p>}
      <ErrorLine error={remove.error} />
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" look="primary" disabled={!dirty || !valid || save.isPending}>
            {t("asg.save")}
          </Button>
          <p role="status" className="text-table">
            {save.isPending ? t("save.saving") : dirty ? t("saveLine.waiting") : save.isSuccess ? t("asg.saved") : ""}
          </p>
          {usedBy ? (
            <p className="w-full text-table text-muted">{t("asg.used", { label: usedBy.label })}</p>
          ) : removing ? (
            <span className="ml-auto flex flex-wrap items-center gap-2">
              <span>{t("asg.removeAsk")}</span>
              <Button disabled={remove.isPending} onClick={() => remove.mutate()}>
                {t("asg.removeYes")}
              </Button>
              <Button onClick={() => setRemoving(false)}>{t("outline.keep")}</Button>
            </span>
          ) : (
            <Button className="ml-auto" onClick={() => setRemoving(true)}>
              {t("asg.remove")}
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
