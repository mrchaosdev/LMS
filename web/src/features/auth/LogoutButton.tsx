import { useMutation } from "@tanstack/react-query";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { LOGIN } from "@/shared/lib/routes";
import { Button, type Look } from "@/shared/ui/Button";

export function LogoutButton({ label, look, className }: { label?: string; look?: Look; className?: string }) {
  // Tải lại cả trang: không còn dữ liệu nào của phiên cũ trong bộ nhớ.
  const logout = useMutation({
    mutationFn: () => api("/auth/logout", { method: "POST" }),
    onSuccess: () => window.location.assign(LOGIN),
  });
  return (
    <>
      <Button look={look ?? "quiet"} className={className ?? ""} disabled={logout.isPending} onClick={() => logout.mutate()}>
        {label ?? t("common.logout")}
      </Button>
      {logout.error && (
        <p role="alert" className="bg-paper px-2 py-1 text-table text-bad">
          {errorText(logout.error)}
        </p>
      )}
    </>
  );
}
