import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { t } from "@/shared/i18n";
import { useTitle } from "./format";
import { CertificateSheet } from "@/shared/ui/art/CertificateSheet";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";

function VerifyForm() {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [invalid, setInvalid] = useState(false);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = code.trim();
    if (value.length < 20 || value.length > 64) return setInvalid(true);
    void navigate(`/chung-chi/${encodeURIComponent(value)}`);
  };
  return (
    <form className="mt-6 grid max-w-xl gap-3" onSubmit={submit} noValidate>
      <Field
        label={t("home.verify.label")}
        autoComplete="off"
        spellCheck={false}
        maxLength={64}
        hint={t("home.verify.hint")}
        error={invalid ? t("home.verify.error") : undefined}
        value={code}
        onChange={(e) => {
          setCode(e.target.value);
          setInvalid(false);
        }}
      />
      <Button type="submit" look="primary" className="justify-self-start">
        {t("home.verify.submit")}
      </Button>
    </form>
  );
}

const STEPS = ["register", "learn", "exam", "cert"] as const;

/** Bốn việc từ đăng ký tới chứng chỉ, rồi ô tra chứng chỉ. */
export function Verify() {
  return (
    <section className="overflow-hidden bg-surface py-14">
      <div className="mx-auto grid max-w-[1328px] items-start gap-x-16 gap-y-12 px-4 lg:grid-cols-2 lg:px-14">
        <div>
          <h2 className="title-page">{t("home.steps")}</h2>
          <ol className="mt-6 grid gap-6">
            {STEPS.map((s, i) => (
              <li key={s} className="grid grid-cols-[2.5rem_minmax(0,1fr)]">
                <span className="text-question font-bold text-brand tabular-nums" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-section font-bold">{t(`home.step.${s}`)}</h3>
                  <p className="max-w-[52ch]">{t(`home.step.${s}.text`)}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <CertificateSheet className="mb-8 w-full max-w-md rotate-2" />
          <h2 className="text-question font-bold">{t("home.verify.title")}</h2>
          <p className="mt-2">{t("home.verify.lead")}</p>
          <VerifyForm />
        </div>
      </div>
    </section>
  );
}

export function LookupPage() {
  useTitle(t("home.nav.verify"));
  return (
    <div className="mx-auto grid max-w-[1328px] items-center gap-12 px-4 py-10 lg:grid-cols-2 lg:px-14">
      <div>
        <h1 className="title-page">{t("home.verify.title")}</h1>
        <p className="mt-3 max-w-[60ch] text-lesson">{t("home.verify.lead")}</p>
        <VerifyForm />
      </div>
      <div className="overflow-hidden rounded-dialog bg-surface p-6 max-lg:hidden">
        <CertificateSheet className="w-full" />
      </div>
    </div>
  );
}
