import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { LearnerRequest, RequestKind } from "@/shared/lib/work";
import { ErrorLine } from "./ErrorLine";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { Field } from "./Field";
import { TextArea } from "./TextArea";

type Props = {
  enrollmentId: string;
  kind: RequestKind;
  targetId?: string;
  /** Chữ trên nút, nói đúng việc ở đúng chỗ. */
  label: string;
  /** Việc đang xin, đọc lại trong hộp. */
  subject: string;
  name?: string;
};

/** Gửi một yêu cầu ngay tại nơi phát sinh. Gửi xong thì tại chỗ dẫn sang trang theo dõi. */
export function RequestButton({ enrollmentId, kind, targetId, label, subject, name = "" }: Props) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [wanted, setWanted] = useState(name);
  const send = useMutation({
    mutationFn: () =>
      api<LearnerRequest>(`/enrollments/${enrollmentId}/requests`, {
        method: "POST",
        body: { kind, reason: reason.trim(), ...(targetId ? { targetId } : {}), ...(kind === "certificate_name" ? { wantedName: wanted.trim() } : {}) },
      }),
    onSuccess: () => {
      setOpen(false);
      setReason("");
      void client.invalidateQueries({ queryKey: ["my-requests"] });
      void client.invalidateQueries({ queryKey: ["enrollment", enrollmentId] });
    },
  });
  const ready = reason.trim().length >= 10 && (kind !== "certificate_name" || wanted.trim() !== "");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready && !send.isPending) send.mutate();
  };
  if (send.isSuccess)
    return (
      <p role="status" className="flex flex-wrap items-center gap-x-3 font-semibold text-ok">
        {t("ask.sent")}
        <Link to="/yeu-cau" className="inline-flex min-h-11 items-center underline underline-offset-4">
          {t("ask.follow")}
        </Link>
      </p>
    );
  return (
    <>
      <Button onClick={() => setOpen(true)}>{label}</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title={label} description={subject}>
        <form className="grid gap-3" onSubmit={submit}>
          <p className="text-table text-muted">{t(`ask.hint.${kind}`)}</p>
          {kind === "certificate_name" && <Field label={t("ask.wanted")} maxLength={200} value={wanted} onChange={(e) => setWanted(e.target.value)} />}
          <TextArea label={t("ask.reason")} hint={t("reason.hint")} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
          <ErrorLine error={send.error} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" look="primary" disabled={!ready || send.isPending}>
              {t("ask.send")}
            </Button>
            <Button onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
