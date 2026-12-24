import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { LOGIN } from "@/shared/lib/routes";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { AuthFrame } from "./AuthFrame";

export function ForgotPage() {
  const [email, setEmail] = useState("");
  const send = useMutation({ mutationFn: () => api("/auth/password/forgot", { method: "POST", body: { email: email.trim() } }) });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!send.isPending) send.mutate();
  };
  return (
    <AuthFrame title={t("auth.forgot.title")}>
      <div className="grid gap-4">
        {send.isSuccess ? (
          <p role="status">{t("auth.forgot.sent")}</p>
        ) : (
          <form className="grid gap-4" onSubmit={submit}>
            <p>{t("auth.forgot.lead")}</p>
            {send.error && (
              <p role="alert" className="font-semibold text-bad">
                {errorText(send.error)}
              </p>
            )}
            <Field label={t("auth.email")} type="email" autoComplete="username" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button type="submit" look="cta" disabled={send.isPending}>
              {t("auth.forgot.submit")}
            </Button>
          </form>
        )}
        <Link to={LOGIN} className="py-2 font-semibold underline underline-offset-4">
          {t("auth.toLogin")}
        </Link>
      </div>
    </AuthFrame>
  );
}
