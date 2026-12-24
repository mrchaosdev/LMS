import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import type { Me } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { useSetMe } from "./useSetMe";

export function CodeForm({ path, submitLabel }: { path: "/auth/mfa" | "/auth/mfa/confirm"; submitLabel: string }) {
  const setMe = useSetMe();
  const [code, setCode] = useState("");
  const [short, setShort] = useState(false);
  const verify = useMutation({
    mutationFn: () => api<Me>(path, { method: "POST", body: { code }, quiet: true }),
    onSuccess: setMe,
    onError: (error) => {
      // Phiên đã hết thì quay về bước nhập mật khẩu.
      if (error instanceof ApiError && error.code === "unauthenticated") setMe(null);
      else setCode("");
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setShort(code.length !== 6);
    if (code.length === 6 && !verify.isPending) verify.mutate();
  };
  const wrong = verify.error instanceof ApiError && (verify.error.code === "invalid" || verify.error.code === "bad_credentials");
  const error = short ? t("auth.mfa.format") : verify.error ? (wrong ? t("auth.mfa.wrong") : errorText(verify.error)) : undefined;
  return (
    <form className="grid gap-4" onSubmit={submit} noValidate>
      <Field
        label={t("auth.mfa.code")}
        error={error}
        inputMode="numeric"
        autoComplete="one-time-code"
        className="text-section tabular-nums"
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
      />
      <Button type="submit" look="cta" disabled={verify.isPending}>
        {submitLabel}
      </Button>
    </form>
  );
}
