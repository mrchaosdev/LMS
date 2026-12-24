import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { useWork, findSaver } from "./store";
import { versionKey, type Version } from "./types";

/** Vì sao bản này chỉ đọc. Phát hiện khóa lúc đang lưu thì tải lại để màn hình đổi theo. */
export function LockedNote({ version }: { version: Version }) {
  const client = useQueryClient();
  useWork();
  const hit = version.chapters.some((c) => c.lessons.some((l) => findSaver(l.id)?.get().status === "locked"));
  useEffect(() => {
    if (hit) void client.invalidateQueries({ queryKey: versionKey(version.id) });
  }, [hit, client, version.id]);
  if (version.can.edit && !hit) return null;
  return (
    <div role="status" className="border-l-8 border-signal bg-paper p-4">
      <p className="font-bold">{t("locked.title")}</p>
      <p>{t(version.status === "draft" ? "locked.draft" : version.status === "in_review" && !version.can.withdraw ? "locked.reviewing" : `locked.${version.status}`)}</p>
      {hit && <p>{t("locked.kept")}</p>}
    </div>
  );
}

export function WithdrawButton({ version }: { version: Version }) {
  const client = useQueryClient();
  const withdraw = useMutation({
    mutationFn: () => api<Version>(`/course-versions/${version.id}/submission`, { method: "DELETE" }),
    onSuccess: (saved) => client.setQueryData(versionKey(version.id), saved),
    onError: () => void client.invalidateQueries({ queryKey: versionKey(version.id) }),
  });
  return (
    <div className="grid justify-items-start gap-2 lg:justify-items-end">
      <p>{t("withdraw.hint")}</p>
      <Button look="cta" disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>
        {t("withdraw.button")}
      </Button>
      {withdraw.error && (
        <p role="alert" className="border-l-8 border-signal pl-2 font-semibold">
          {errorText(withdraw.error)}
        </p>
      )}
    </div>
  );
}
