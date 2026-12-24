import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { ME_KEY, useMe } from "@/shared/lib/session";
import type { Me } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { PasswordField } from "@/shared/ui/PasswordField";
import { DisplaySettings } from "./DisplaySettings";
import { WelcomeDialog } from "./Welcome";

const Done = ({ text }: { text: string }) => (
  <p role="status" className={text ? "border-l-8 border-ok bg-paper p-3 font-semibold" : "sr-only"}>
    {text}
  </p>
);

function NameForm({ me }: { me: Me }) {
  const client = useQueryClient();
  const [fullName, setFullName] = useState(me.fullName);
  const save = useMutation({
    mutationFn: () => api<Me>("/me/profile", { method: "PUT", body: { fullName: fullName.trim() } }),
    onSuccess: (next) => client.setQueryData(ME_KEY, next),
  });
  const locked = save.error instanceof ApiError && save.error.status === 409;
  const unchanged = fullName.trim() === me.fullName || !fullName.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!unchanged && !save.isPending) save.mutate();
  };
  return (
    <form className="grid content-start gap-3 bg-paper p-4" onSubmit={submit} noValidate>
      <h2 className="text-section">{t("account.name")}</h2>
      <p className="text-table break-all text-muted">{me.email}</p>
      <Field
        label={t("account.fullName")}
        autoComplete="name"
        maxLength={200}
        value={fullName}
        onChange={(e) => {
          setFullName(e.target.value);
          save.reset();
        }}
        error={save.error && !locked ? (save.error instanceof ApiError && save.error.fields.fullName) || errorText(save.error) : undefined}
      />
      {locked ? (
        <p role="alert" className="border-l-8 border-signal pl-3 font-semibold">
          {t("account.locked")}
        </p>
      ) : (
        <p className="text-table text-muted">{t("account.nameHint")}</p>
      )}
      <Done text={save.isSuccess ? t("account.nameSaved") : ""} />
      <Button type="submit" look="primary" className="justify-self-start" disabled={unchanged || locked || save.isPending}>
        {t("account.saveName")}
      </Button>
    </form>
  );
}

function PasswordForm({ me }: { me: Me }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [checked, setChecked] = useState(false);
  const save = useMutation({
    mutationFn: () => api("/auth/password", { method: "PUT", body: { current, next } }),
    onSuccess: () => {
      setCurrent("");
      setNext("");
      setChecked(false);
    },
  });
  const fields = save.error instanceof ApiError ? save.error.fields : {};
  const short = next.length < 12;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (current && !short && !save.isPending) save.mutate();
  };
  const edit = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value);
    save.reset();
  };
  return (
    <form className="grid content-start gap-3 bg-paper p-4" onSubmit={submit} noValidate>
      <h2 className="text-section">{t("account.password")}</h2>
      {/* Trình quản lý mật khẩu cần biết mật khẩu này của tài khoản nào. */}
      <input type="email" autoComplete="username" value={me.email} readOnly hidden />
      <PasswordField
        label={t("account.current")}
        autoComplete="current-password"
        maxLength={128}
        value={current}
        onChange={edit(setCurrent)}
        error={fields.current ? t("account.wrongCurrent") : checked && !current ? t("account.needCurrent") : undefined}
      />
      <PasswordField
        label={t("account.next")}
        autoComplete="new-password"
        maxLength={128}
        value={next}
        onChange={edit(setNext)}
        hint={t("account.nextHint")}
        error={fields.next ?? (checked && short ? t("account.short") : undefined)}
      />
      {save.error && !fields.current && !fields.next && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(save.error)}
        </p>
      )}
      <Done text={save.isSuccess ? t("account.passwordSaved") : ""} />
      <Button type="submit" look="primary" className="justify-self-start" disabled={save.isPending}>
        {t("account.savePassword")}
      </Button>
    </form>
  );
}

export function AccountPage() {
  const [welcome, setWelcome] = useState(false);
  const { data: me } = useMe();
  if (!me) return null;
  return (
    <>
      <PageBand title={t("account.title")} lead={me.roles.map((r) => t(`role.${r.role}`)).join(", ")} />
      <PageBody>
        <div className="grid max-w-4xl grid-cols-[minmax(0,1fr)] items-start gap-6 md:grid-cols-2">
          <NameForm me={me} />
          <PasswordForm me={me} />
          <DisplaySettings onReplayWelcome={() => setWelcome(true)} />
        </div>
        <WelcomeDialog name={me.fullName} open={welcome} onClose={() => setWelcome(false)} />
      </PageBody>
    </>
  );
}
