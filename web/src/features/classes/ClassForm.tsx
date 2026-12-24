import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import type { ClassDetail, StaffRole } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { TextArea } from "@/shared/ui/TextArea";
import { classKey } from "./queries";

type Values = { title: string; capacity: string; startsOn: string; endsOn: string; instructors: string; coordinators: string };

const emails = (c: ClassDetail, role: StaffRole) => c.staff.filter((s) => s.role === role).map((s) => s.email).join("\n");
const split = (text: string) => text.split(/[\s,;]+/).filter(Boolean);

const current = (c: ClassDetail): Values => ({
  title: c.title,
  capacity: String(c.capacity),
  startsOn: c.startsOn,
  endsOn: c.endsOn,
  instructors: emails(c, "instructor"),
  coordinators: emails(c, "coordinator"),
});

/**
 * Chỉ giữ ô người dùng đã đụng tới. Có người khác sửa trước thì tải bản mới:
 * ô chưa sửa lấy giá trị mới, chữ đang gõ còn nguyên.
 */
export function ClassForm({ detail, onDone, onCancel }: { detail: ClassDetail; onDone: () => void; onCancel: () => void }) {
  const client = useQueryClient();
  const [version, setVersion] = useState(detail.version);
  const [edits, setEdits] = useState<Partial<Values>>({});
  const [reloaded, setReloaded] = useState(false);
  const v = { ...current(detail), ...edits };
  const set = (key: keyof Values) => (e: { target: { value: string } }) => setEdits({ ...edits, [key]: e.target.value });
  const taken = detail.counts.enrolled + detail.counts.reserved;
  const capacity = Number(v.capacity);
  const badCapacity = !Number.isInteger(capacity) || capacity < Math.max(1, taken) || capacity > 1000;
  const badDates = v.endsOn < v.startsOn;
  const noCoordinator = split(v.coordinators).length === 0;

  const save = useMutation({
    mutationFn: () =>
      api<ClassDetail>(`/classes/${detail.id}`, {
        method: "PUT",
        body: {
          version,
          title: v.title.trim(),
          capacity,
          startsOn: v.startsOn,
          endsOn: v.endsOn,
          instructorEmails: split(v.instructors),
          coordinatorEmails: split(v.coordinators),
        },
      }),
    onSuccess: (next) => {
      client.setQueryData(classKey(detail.id), next);
      onDone();
    },
  });
  const reload = useMutation({
    mutationFn: () => client.fetchQuery({ queryKey: classKey(detail.id), queryFn: () => api<ClassDetail>(`/classes/${detail.id}`), staleTime: 0 }),
    onSuccess: (next) => {
      setVersion(next.version);
      setReloaded(true);
      save.reset();
    },
  });
  const server = save.error instanceof ApiError ? save.error : null;
  const conflict = server?.status === 409 && server.code === "conflict";
  const blocked = !v.title.trim() || badCapacity || badDates || noCoordinator || !v.startsOn || !v.endsOn;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setReloaded(false);
    if (!blocked && !save.isPending) save.mutate();
  };

  return (
    <form className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4 bg-paper p-4 sm:grid-cols-2" onSubmit={submit} noValidate>
      <h2 className="text-section sm:col-span-2">{t("cls.edit.start")}</h2>
      <div className="sm:col-span-2">
        <Field label={t("cls.new.name")} autoFocus maxLength={200} value={v.title} onChange={set("title")} error={v.title.trim() ? server?.fields.title : t("cls.edit.needTitle")} />
      </div>
      <Field
        label={t("cls.new.capacity")}
        type="number"
        min={Math.max(1, taken)}
        max={1000}
        value={v.capacity}
        onChange={set("capacity")}
        hint={t("cls.edit.min", { n: taken })}
        error={badCapacity ? t("cls.edit.badCapacity", { n: Math.max(1, taken) }) : server?.fields.capacity}
      />
      <div className="max-sm:hidden" />
      <Field label={t(detail.kind === "scheduled" ? "cls.new.starts" : "cls.new.enrollFrom")} type="date" value={v.startsOn} onChange={set("startsOn")} error={server?.fields.startsOn} />
      <Field
        label={t(detail.kind === "scheduled" ? "cls.new.ends" : "cls.new.enrollTo")}
        type="date"
        min={v.startsOn}
        value={v.endsOn}
        onChange={set("endsOn")}
        error={badDates ? t("cls.new.endBeforeStart") : server?.fields.endsOn}
      />
      <TextArea label={t("cls.new.instructors")} hint={t("cls.edit.instructorsHint")} rows={3} value={v.instructors} onChange={set("instructors")} error={server?.fields.instructorEmails} />
      <TextArea
        label={t("cls.edit.coordinators")}
        hint={t("cls.edit.coordinatorsHint")}
        rows={3}
        value={v.coordinators}
        onChange={set("coordinators")}
        error={noCoordinator ? t("cls.edit.needCoordinator") : server?.fields.coordinatorEmails}
      />
      {conflict && (
        <div role="alert" className="grid justify-items-start gap-2 border-l-8 border-bad bg-surface p-3 sm:col-span-2">
          <p className="font-semibold">{t("cls.edit.conflict")}</p>
          <Button disabled={reload.isPending} onClick={() => reload.mutate()}>
            {t("cls.edit.reload")}
          </Button>
        </div>
      )}
      {reloaded && (
        <p role="status" className="border-l-8 border-signal pl-3 font-semibold sm:col-span-2">
          {t("cls.edit.reloaded", { title: detail.title, capacity: detail.capacity })}
        </p>
      )}
      {((save.error && !conflict) || reload.error) && (
        <p role="alert" className="font-semibold text-bad sm:col-span-2">
          {errorText(save.error ?? reload.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <Button type="submit" look="primary" disabled={blocked || save.isPending || conflict}>
          {t("cls.edit.save")}
        </Button>
        <Button onClick={onCancel}>{t("common.cancel")}</Button>
      </div>
    </form>
  );
}
