import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { t } from "@/shared/i18n";
import { CertificateSheet } from "@/shared/ui/art/CertificateSheet";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";

export function Verify() {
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
    <section className="ver" id="xac-minh">
      <div className="wrap">
        <div className="vt">
          <h2 className="title-display">{t("home.verify.title")}</h2>
          <p>{t("home.verify.lead")}</p>
          <form className="grid justify-items-start gap-3" onSubmit={submit} noValidate>
            <div className="w-full">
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
            </div>
            {/* Nút cam duy nhất của trang nằm ở đầu trang. */}
            <Button type="submit" look="primary">
              {t("home.verify.submit")}
            </Button>
          </form>
        </div>
        <CertificateSheet className="cert" />
      </div>
    </section>
  );
}
