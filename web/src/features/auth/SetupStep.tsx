import { useQuery } from "@tanstack/react-query";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { CodeForm } from "./CodeForm";

type Setup = { secret: string; otpauthUrl: string; qrSvg: string };

export function SetupStep() {
  // Mỗi lần gọi máy chủ tạo khóa mới, nên chỉ gọi một lần và không giữ lại sau khi rời trang.
  const setup = useQuery({
    queryKey: ["mfa-setup"],
    queryFn: () => api<Setup>("/auth/mfa/setup", { method: "POST" }),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (setup.isPending) return <Loading rows={4} />;
  if (setup.isError) return <ErrorState error={setup.error} onRetry={() => void setup.refetch()} />;
  return (
    <div className="grid gap-4">
      <p>{t("auth.setup.lead")}</p>
      <img src={setup.data.qrSvg} alt={t("auth.setup.qr")} className="size-48 bg-paper" />
      <div>
        <p className="font-semibold">{t("auth.setup.manual")}</p>
        <code className="text-lesson break-all select-all">{setup.data.secret}</code>
      </div>
      <CodeForm path="/auth/mfa/confirm" submitLabel={t("auth.setup.submit")} />
    </div>
  );
}
