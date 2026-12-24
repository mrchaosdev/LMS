import { Link, useRouteError } from "react-router";
import { t, useLang } from "@/shared/i18n";
import { Button, buttonClass } from "@/shared/ui/Button";

export function NotFound() {
  useLang();
  return (
    <div className="mx-auto grid max-w-[70ch] justify-items-start gap-4 px-4 py-12">
      <h1 className="title-page">{t("notFound.title")}</h1>
      <p>{t("notFound.hint")}</p>
      <Link to="/" className={buttonClass("primary")}>
        {t("common.home")}
      </Link>
    </div>
  );
}

/** Bắt lỗi vẽ trang và lỗi tải phần mã của trang (thường do mất mạng). */
export function RouteError() {
  useLang();
  const error = useRouteError();
  console.error(error);
  return (
    <div role="alert" className="mx-auto grid max-w-[70ch] justify-items-start gap-4 px-4 py-12">
      <h1 className="title-page">{t("err.title")}</h1>
      <p>{t("err.unknown")}</p>
      <Button look="primary" onClick={() => window.location.reload()}>
        {t("err.reload")}
      </Button>
    </div>
  );
}
