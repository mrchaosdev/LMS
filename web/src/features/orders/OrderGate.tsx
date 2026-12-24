import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { ApiError } from "@/shared/lib/api";
import { buttonClass } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody } from "@/shared/ui/PageBand";

/** Đang tải, lỗi, hoặc đơn không thuộc doanh nghiệp của người xem (máy chủ trả 404). */
export function OrderGate({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const missing = error instanceof ApiError && (error.status === 404 || error.status === 403);
  return (
    <>
      <PageBand title={t("nav.orders")} back={{ to: "/don", label: t("orders.back") }} />
      <PageBody>
        {missing ? (
          <EmptyState title={t("orders.missing")} hint={t("orders.missingHint")} action={<Link to="/don" className={buttonClass()}>{t("orders.back")}</Link>} />
        ) : error ? (
          <ErrorState error={error} onRetry={onRetry} />
        ) : (
          <Loading rows={5} />
        )}
      </PageBody>
    </>
  );
}
