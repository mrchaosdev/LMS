import { Navigate, useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { homeFor, safeNext } from "@/shared/lib/routes";
import { useMe } from "@/shared/lib/session";
import { Loading } from "@/shared/ui/Loading";
import { AuthFrame } from "./AuthFrame";
import { CodeForm } from "./CodeForm";
import { LogoutButton } from "./LogoutButton";
import { PasswordStep } from "./PasswordStep";
import { SetupStep } from "./SetupStep";

export function LoginPage() {
  const [params] = useSearchParams();
  const { data: me, isPending } = useMe();

  if (me?.next === "done") return <Navigate to={safeNext(params.get("tiep")) ?? homeFor(me)} replace />;
  const step = me?.next;
  const title = step === "mfa" ? t("auth.mfa.title") : step === "mfa_setup" ? t("auth.setup.title") : t("auth.login.title");

  return (
    <AuthFrame title={title}>
      {isPending ? (
        <Loading />
      ) : step ? (
        <div className="grid gap-4">
          {step === "mfa" && <p>{t("auth.mfa.lead")}</p>}
          {step === "mfa" ? <CodeForm path="/auth/mfa" submitLabel={t("auth.mfa.submit")} /> : <SetupStep />}
          <LogoutButton label={t("auth.relogin")} />
        </div>
      ) : (
        <PasswordStep />
      )}
    </AuthFrame>
  );
}
