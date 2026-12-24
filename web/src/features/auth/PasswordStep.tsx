import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import type { Me } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { PasswordField } from "@/shared/ui/PasswordField";
import { useSetMe } from "./useSetMe";

export function PasswordStep() {
  const setMe = useSetMe();
  // Vừa nhận thư mời: email được điền sẵn, không nằm trên địa chỉ.
  const from = useLocation().state as { email?: string; accepted?: boolean } | null;
  const invited = from?.email;
  const [email, setEmail] = useState(invited ?? "");
  const [password, setPassword] = useState("");
  const login = useMutation({
    mutationFn: () => api<Me>("/auth/login", { method: "POST", body: { email: email.trim(), password }, quiet: true }),
    onSuccess: setMe,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!login.isPending) login.mutate();
  };
  return (
    <form className="grid gap-4" onSubmit={submit}>
      {from?.accepted && !login.error && (
        <p role="status" className="border-l-8 border-ok bg-paper p-3 font-semibold">
          {t("invite.signIn")}
        </p>
      )}
      {login.error && (
        <p role="alert" className="border-l-8 border-bad bg-paper p-3 font-semibold text-bad">
          {errorText(login.error)}
        </p>
      )}
      <Field label={t("auth.email")} type="email" autoComplete="username" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
      <PasswordField label={t("auth.password")} autoComplete="current-password" required maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
      <Button type="submit" look="cta" disabled={login.isPending}>
        {login.isPending ? t("auth.login.busy") : t("auth.login.submit")}
      </Button>
      <Link to="/quen-mat-khau" className="py-2 font-semibold underline underline-offset-4">
        {t("auth.forgot.link")}
      </Link>
    </form>
  );
}
