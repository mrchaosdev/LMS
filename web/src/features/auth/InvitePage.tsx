import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { loginPath } from "@/shared/lib/routes";
import { useMe } from "@/shared/lib/session";
import { Button, buttonClass } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { AuthFrame } from "./AuthFrame";
import { LogoutButton } from "./LogoutButton";
import { PasswordField } from "./PasswordField";

type Invitation = { fullName: string; email: string; organizationName: string; classTitle: string; startsOn: string; needsPassword: boolean };

const readToken = (hash: string) => hash.replace(/^#(token=)?/, "");
const gone = (error: unknown) => error instanceof ApiError && (error.status === 404 || error.status === 422);

export function InvitePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const [token, setToken] = useState(() => readToken(location.hash));
  const [password, setPassword] = useState("");
  const [checked, setChecked] = useState(false);

  // Đọc xong thì xóa mã khỏi thanh địa chỉ và lịch sử.
  useEffect(() => {
    if (!location.hash) return;
    setToken(readToken(location.hash));
    void navigate({ pathname: location.pathname }, { replace: true });
  }, [location.hash, location.pathname, navigate]);

  const lookup = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => api<Invitation>("/invitations/lookup", { method: "POST", body: { token }, quiet: true }),
    enabled: token !== "",
    staleTime: Infinity,
    gcTime: 0,
  });
  const invite = lookup.data;
  const accept = useMutation({
    mutationFn: () => api("/invitations/accept", { method: "POST", body: invite?.needsPassword ? { token, password } : { token }, quiet: true }),
    onSuccess: () => {
      // Đang đăng nhập bằng tài khoản khác thì ở lại để nói rõ, không đẩy sang lớp của người kia.
      if (me?.next === "done" && me.email.toLowerCase() !== invite?.email.toLowerCase()) return;
      void navigate(loginPath("/hoc"), { state: { email: invite?.email } });
    },
  });
  const short = invite?.needsPassword === true && password.length < 12;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (!short && !accept.isPending) accept.mutate();
  };

  const dead = !token || gone(lookup.error) || (accept.error instanceof ApiError && accept.error.status === 404);
  return (
    <AuthFrame title={t("invite.title")}>
      {dead ? (
        <div className="grid justify-items-start gap-4">
          <p role="alert">{t(token ? "invite.expired" : "invite.missing")}</p>
          <Link to={loginPath("/hoc")} className={buttonClass("primary")}>
            {t("common.login")}
          </Link>
        </div>
      ) : accept.isSuccess && invite ? (
        <div className="grid justify-items-start gap-4">
          <p role="status">{t("invite.otherAccount", { other: me?.email ?? "", email: invite.email })}</p>
          <LogoutButton look="cta" />
        </div>
      ) : !invite ? (
        lookup.error ? <ErrorState error={lookup.error} onRetry={() => void lookup.refetch()} /> : <Loading />
      ) : (
        <form className="grid gap-4" onSubmit={submit} noValidate>
          <p className="text-lesson break-words">{t("invite.lead", { org: invite.organizationName, name: invite.fullName })}</p>
          <div className="border-l-8 border-signal pl-3">
            <p className="text-section font-bold break-words">{invite.classTitle}</p>
            <p>{t("invite.starts", { date: formatDate(invite.startsOn) })}</p>
          </div>
          <p className="break-all">{t("invite.account", { email: invite.email })}</p>
          {invite.needsPassword ? (
            <PasswordField
              label={t("invite.password")}
              autoComplete="new-password"
              maxLength={128}
              hint={t("auth.reset.rule")}
              error={checked && short ? t("auth.reset.short") : undefined}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          ) : (
            <p>{t("invite.hasPassword")}</p>
          )}
          {accept.error && (
            <p role="alert" className="font-semibold text-bad">
              {errorText(accept.error)}
            </p>
          )}
          <Button type="submit" look="cta" disabled={accept.isPending}>
            {t("invite.accept")}
          </Button>
        </form>
      )}
    </AuthFrame>
  );
}
