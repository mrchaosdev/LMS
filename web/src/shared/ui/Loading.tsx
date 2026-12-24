import { t } from "@/shared/i18n";

/** Giữ chỗ đúng chiều cao các dòng sắp tới để trang không giật. */
export function Loading({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" className="grid gap-2 py-2">
      <p className="text-table text-muted">{t("common.loading")}</p>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-11 rounded-field bg-selected" aria-hidden="true" />
      ))}
    </div>
  );
}
