import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import { t } from "@/shared/i18n";
import { errorText } from "@/shared/lib/api";
import { Button } from "./Button";
import { TextArea } from "./TextArea";

type Props = {
  start: string;
  label: string;
  hint: string;
  submit: string;
  run: (reason: string) => Promise<unknown>;
  onDone: () => void;
  /** Ô nhập thêm đặt trên lý do. */
  extra?: ReactNode;
  invalid?: string | undefined;
};

/** Thao tác không hoàn tác được: mở tại chỗ, bắt buộc lý do, nút nói đúng việc sẽ xảy ra. */
export function ReasonForm({ start, label, hint, submit, run, onDone, extra, invalid }: Props) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const action = useMutation({
    mutationFn: () => run(reason.trim()),
    onSuccess: () => {
      setOpen(false);
      setReason("");
      onDone();
    },
  });
  if (!open) return <Button onClick={() => setOpen(true)}>{start}</Button>;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!action.isPending && !invalid) action.mutate();
  };
  return (
    <form className="grid gap-2 border-t border-line pt-3" onSubmit={send}>
      {extra}
      {invalid && (
        <p role="alert" className="text-table font-semibold text-bad">
          {invalid}
        </p>
      )}
      <TextArea label={label} hint={hint} autoFocus required minLength={10} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} />
      {action.error && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(action.error)}
        </p>
      )}
      <Button type="submit" look="primary" disabled={action.isPending || reason.trim().length < 10 || Boolean(invalid)}>
        {submit}
      </Button>
      <Button onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
    </form>
  );
}
