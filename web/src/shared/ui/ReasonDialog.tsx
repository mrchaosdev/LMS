import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { t } from "@/shared/i18n";
import { errorText } from "@/shared/lib/api";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { TextArea } from "./TextArea";

type Props = {
  title: string;
  submit: string;
  run: (reason: string) => Promise<unknown>;
  onDone: () => void;
  onClose: () => void;
  /** Hậu quả, và ô nhập thêm nếu có. */
  children: ReactNode;
  invalid?: boolean;
  explain?: (error: unknown) => string;
};

/** Hộp xác nhận bắt lý do cho việc không quay lui được. Chỉ vẽ khi đang mở. */
export function ReasonDialog({ title, submit, run, onDone, onClose, children, invalid = false, explain = errorText }: Props) {
  const [reason, setReason] = useState("");
  const action = useMutation({ mutationFn: () => run(reason.trim()), onSuccess: onDone });
  const blocked = invalid || reason.trim().length < 10;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!blocked && !action.isPending) action.mutate();
  };
  return (
    <Dialog open onClose={onClose} title={title}>
      <form className="grid gap-3" onSubmit={send}>
        {children}
        <TextArea label={t("reason.label")} hint={t("reason.hint")} rows={3} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
        {action.error && (
          <p role="alert" className="border-l-8 border-bad pl-3 font-semibold text-bad">
            {explain(action.error)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" look="primary" disabled={blocked || action.isPending}>
            {submit}
          </Button>
          <Button onClick={onClose}>{t("reason.keep")}</Button>
        </div>
      </form>
    </Dialog>
  );
}
