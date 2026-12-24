import { t } from "@/shared/i18n";

export function SkipLink() {
  return (
    <a href="#main" className="sr-only z-50 rounded-field bg-paper p-3 font-semibold focus:not-sr-only focus:fixed focus:top-2 focus:left-2">
      {t("common.skip")}
    </a>
  );
}
