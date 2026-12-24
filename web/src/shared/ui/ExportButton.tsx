import { useMutation } from "@tanstack/react-query";
import { t } from "@/shared/i18n";
import { ApiError, download, errorText } from "@/shared/lib/api";
import { Button } from "./Button";

type Props = {
  path: string;
  /** Bộ lọc đang áp, đúng tên tham số của API. Giá trị rỗng bị bỏ. */
  params?: Record<string, string>;
  fileName: string;
  label?: string;
};

export function ExportButton({ path, params = {}, fileName, label }: Props) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v)).toString();
  const url = query ? `${path}?${query}` : path;
  const file = useMutation({ mutationFn: (from: string) => download(from, fileName) });
  // Lỗi của bộ lọc cũ không còn đúng khi đã đổi bộ lọc.
  const error = file.variables === url ? file.error : null;
  const tooMany = error instanceof ApiError && error.status === 422;
  return (
    <div className="grid justify-items-start gap-1">
      <Button disabled={file.isPending} onClick={() => file.mutate(url)}>
        {file.isPending ? t("export.busy") : (label ?? t("export.excel"))}
      </Button>
      <p role="status" className="sr-only">
        {file.isSuccess && file.variables === url ? t("export.done") : ""}
      </p>
      {error && (
        <p role="alert" className="max-w-[44ch] border-l-8 border-bad bg-paper p-2 text-table font-semibold text-bad">
          {tooMany ? t("export.tooMany") : errorText(error)}
        </p>
      )}
    </div>
  );
}
