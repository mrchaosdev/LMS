import { t } from "@/shared/i18n";
import { errorText } from "@/shared/lib/api";
import { Button } from "./Button";

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: (() => void) | undefined }) {
  return (
    <div role="alert" className="grid justify-items-start gap-2 border-l-8 border-bad bg-paper p-4">
      <p className="font-bold">{t("err.title")}</p>
      <p>{errorText(error)}</p>
      {onRetry && <Button onClick={onRetry}>{t("common.retry")}</Button>}
    </div>
  );
}
