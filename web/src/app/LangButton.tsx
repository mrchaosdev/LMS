import { setLang, t, useLang } from "@/shared/i18n";

export function LangButton({ className = "" }: { className?: string }) {
  const lang = useLang();
  return (
    <button type="button" lang={lang === "vi" ? "en" : "vi"} className={`min-h-11 rounded-field px-3 py-2 underline underline-offset-4 ${className}`} onClick={() => setLang(lang === "vi" ? "en" : "vi")}>
      {t("common.langOther")}
    </button>
  );
}
