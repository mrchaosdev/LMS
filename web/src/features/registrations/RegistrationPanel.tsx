import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { formatDate, formatTime, t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import type { ClassSummary, Page } from "@/shared/lib/types";
import { Button, buttonClass } from "@/shared/ui/Button";
import { Select } from "@/shared/ui/Select";
import { TextArea } from "@/shared/ui/TextArea";
import type { Registration, RegistrationStatus } from "./types";

type Props = { row: Registration; canEnroll: boolean; canOrder: boolean; onDone: (notice: string) => void };

/** Gọi cho người đăng ký, ghi lại, rồi ghi danh vào lớp. Xong việc này thì danh sách tự bớt. */
export function RegistrationPanel({ row: r, canEnroll, canOrder, onDone }: Props) {
  const client = useQueryClient();
  const [note, setNote] = useState(r.staffNote);
  const [classId, setClassId] = useState(r.classId ?? "");
  const closed = r.status === "enrolled";
  const personal = r.company === null;
  const classes = useQuery({
    queryKey: ["registrations", "classes", r.courseTitle],
    queryFn: ({ signal }) => api<Page<ClassSummary>>(`/classes?${new URLSearchParams({ q: r.courseTitle, pageSize: "50" })}`, { signal }),
    enabled: canEnroll && personal && !closed,
  });
  const today = new Date().toISOString().slice(0, 10);
  const open = classes.data?.items.filter((c) => c.courseTitle === r.courseTitle && !c.cancelled && c.endsOn >= today && c.counts.enrolled + c.counts.reserved < c.capacity) ?? [];
  const chosen = open.some((c) => c.id === classId) ? classId : "";

  const after = (notice: string) => {
    void client.invalidateQueries({ queryKey: ["registrations"] });
    void client.invalidateQueries({ queryKey: ["admin", "overview"] });
    onDone(notice);
  };
  const save = useMutation({
    mutationFn: (status: RegistrationStatus) => api(`/registrations/${r.id}`, { method: "PUT", body: { version: r.version, status, staffNote: note.trim() } }),
    onSuccess: (_, status) => after(t(`reg.saved.${status}` as "reg.saved.contacted", { name: r.fullName })),
  });
  const enroll = useMutation({
    mutationFn: () => api(`/registrations/${r.id}/enroll`, { method: "POST", body: { version: r.version, classId: chosen } }),
    onSuccess: () => after(t("reg.enrolled", { name: r.fullName, code: open.find((c) => c.id === chosen)?.code ?? "" })),
  });
  const busy = save.isPending || enroll.isPending;
  const error = save.error ?? enroll.error;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div>
        <h2 className="text-section break-words">{r.fullName}</h2>
        {r.company && (
          <p className="font-semibold break-words">
            {r.company}, {t("reg.seats", { n: r.seats })}
          </p>
        )}
        <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} className="flex min-h-11 items-center text-lesson font-bold underline underline-offset-4">
          {r.phone}
        </a>
        <a href={`mailto:${r.email}?subject=${encodeURIComponent(r.reference)}`} className="flex min-h-11 items-center break-all underline underline-offset-4">
          {r.email}
        </a>
        <p className="text-table text-muted">
          {r.reference}, {formatTime(r.createdAt)}
        </p>
      </div>
      <p className="break-words">
        <b>{r.courseTitle}</b>
        <span className="block">{r.classCode ? t("reg.wants", { code: r.classCode }) : t("reg.wantsNone")}</span>
      </p>
      {r.note && <blockquote className="border-l-4 border-signal pl-3 break-words whitespace-pre-line">{r.note}</blockquote>}
      {closed ? (
        <p>
          {r.classId ? (
            <Link to={`/lop/${r.classId}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
              {t("reg.openClass", { code: r.classCode ?? "" })}
            </Link>
          ) : null}
          {r.staffNote && <span className="block whitespace-pre-line">{r.staffNote}</span>}
        </p>
      ) : (
        <>
          <TextArea label={t("reg.note")} hint={t("reg.noteHint")} rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => save.mutate("contacted")}>
              {t(r.status === "contacted" ? "reg.saveNote" : "reg.contacted")}
            </Button>
            {r.status === "declined" ? (
              <Button disabled={busy} onClick={() => save.mutate("new")}>
                {t("reg.reopen")}
              </Button>
            ) : (
              <Button disabled={busy} onClick={() => save.mutate("declined")}>
                {t("reg.decline")}
              </Button>
            )}
          </div>
          {canEnroll && personal && r.status !== "declined" && (
            <div className="grid gap-3 border-t border-line pt-4">
              {classes.data && open.length === 0 ? (
                <p>{t("reg.noClass")}</p>
              ) : (
                <>
                  <Select
                    label={t("reg.class")}
                    value={chosen}
                    onChange={(e) => setClassId(e.target.value)}
                    options={[["", t("reg.pickClass")], ...open.map((c): [string, string] => [c.id, `${c.code}, ${formatDate(c.startsOn)}, ${t("reg.left", { n: c.capacity - c.counts.enrolled - c.counts.reserved })}`])]}
                  />
                  <Button look="cta" disabled={busy || !chosen} onClick={() => enroll.mutate()}>
                    {t("reg.enroll")}
                  </Button>
                  <p className="text-table text-muted">{t("reg.enrollNote")}</p>
                </>
              )}
            </div>
          )}
        </>
      )}
      {!personal && (
        <div className="grid gap-2 border-t border-line pt-4">
          {r.orderId ? (
            <Link to={`/don/${r.orderId}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
              {t("reg.order", { number: r.orderNumber ?? "" })}
            </Link>
          ) : (
            <>
              {canOrder && r.status !== "declined" && (
                <Link
                  to={`/don/moi?dangky=${r.id}`}
                  state={{ company: r.company, courseTitle: r.courseTitle, seats: r.seats, reference: r.reference }}
                  className={buttonClass("cta")}
                >
                  {t("reg.newOrder")}
                </Link>
              )}
              <p className="text-table">{t("reg.companyNote")}</p>
            </>
          )}
        </div>
      )}
      {error && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(error)}
        </p>
      )}
      {r.handledBy && <p className="text-table text-muted">{t("reg.handledBy", { name: r.handledBy })}</p>}
    </div>
  );
}
