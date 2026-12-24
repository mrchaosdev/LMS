import { useMutation } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { LOGIN } from "@/shared/lib/routes";
import { Button, buttonClass } from "@/shared/ui/Button";
import { AuthFrame } from "./AuthFrame";
import { PasswordField } from "@/shared/ui/PasswordField";

export function ResetPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [token, setToken] = useState(() => location.hash.replace(/^#(token=)?/, ""));
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [checked, setChecked] = useState(false);

  // Đọc xong thì xóa mã khỏi thanh địa chỉ và lịch sử. Dán liên kết khác vào cùng tab vẫn nhận.
  useEffect(() => {
    if (!location.hash) return;
    setToken(location.hash.replace(/^#(token=)?/, ""));
    void navigate({ pathname: location.pathname }, { replace: true });
  }, [location.hash, location.pathname, navigate]);

  const reset = useMutation({ mutationFn: () => api("/auth/password/reset", { method: "POST", body: { token, password }, quiet: true }) });
  const short = password.length < 12;
  const mismatch = password !== again;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!short && !mismatch && !reset.isPending) reset.mutate();
  };
  const expired = reset.error instanceof ApiError && reset.error.status === 404;

  return (
    <AuthFrame title={t("auth.reset.title")}>
      {reset.isSuccess ? (
        <div className="grid justify-items-start gap-4">
          <p role="status">{t("auth.reset.done")}</p>
          <Link to={LOGIN} className={buttonClass("cta")}>
            {t("common.login")}
          </Link>
        </div>
      ) : !token || expired ? (
        <div className="grid justify-items-start gap-4">
          <p role="alert">{expired ? t("auth.reset.expired") : t("auth.reset.missing")}</p>
          <Link to="/quen-mat-khau" className={buttonClass("cta")}>
            {t("auth.reset.again")}
          </Link>
        </div>
      ) : (
        <form className="grid gap-4" onSubmit={submit} noValidate>
          {reset.error && (
            <p role="alert" className="font-semibold text-bad">
              {errorText(reset.error)}
            </p>
          )}
          <PasswordField
            label={t("auth.reset.new")}
            autoComplete="new-password"
            maxLength={128}
            hint={t("auth.reset.rule")}
            error={checked && short ? t("auth.reset.short") : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <PasswordField
            label={t("auth.reset.confirm")}
            autoComplete="new-password"
            maxLength={128}
            error={checked && mismatch ? t("auth.reset.mismatch") : undefined}
            value={again}
            onChange={(e) => setAgain(e.target.value)}
          />
          <Button type="submit" look="cta" disabled={reset.isPending}>
            {t("auth.reset.submit")}
          </Button>
        </form>
      )}
    </AuthFrame>
  );
}
