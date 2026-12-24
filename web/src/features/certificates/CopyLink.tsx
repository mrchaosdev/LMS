import { useState } from "react";
import { t } from "@/shared/i18n";
import { Button } from "@/shared/ui/Button";
import { verifyUrl } from "./validity";

export function CopyLink({ code }: { code: string }) {
  const [message, setMessage] = useState("");
  const url = verifyUrl(code);
  const copy = () =>
    void navigator.clipboard.writeText(url).then(
      () => setMessage(t("cert.copied")),
      () => setMessage(t("cert.copyFailed", { url })),
    );
  return (
    <>
      <Button onClick={copy}>{t("cert.copy")}</Button>
      <p role="status" className={message ? "w-full font-semibold break-all text-ok" : "sr-only"}>
        {message}
      </p>
    </>
  );
}
