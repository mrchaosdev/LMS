import { Dialog as Base } from "@base-ui/react/dialog";
import type { ReactNode } from "react";
import { t } from "@/shared/i18n";
import { Button } from "@/shared/ui/Button";

type Props = { open: boolean; onClose: () => void; title: string; side: "left" | "right"; children: ReactNode };

/** Ngăn mở từ cạnh, cho màn hình hẹp. Giữ tiêu điểm bên trong và trả về nút đã mở. */
export function Drawer({ open, onClose, title, side, children }: Props) {
  return (
    <Base.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Base.Portal>
        <Base.Backdrop className="day fixed inset-0 bg-ink/70" />
        <Base.Popup className={`fixed inset-y-0 w-[min(360px,calc(100vw-40px))] overflow-y-auto bg-paper shadow-float ${side === "left" ? "left-0" : "right-0"}`}>
          <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-line bg-paper px-4 py-2">
            <Base.Title className="text-section font-bold">{title}</Base.Title>
            <Button onClick={onClose}>{t("common.close")}</Button>
          </div>
          <div className="p-4">{children}</div>
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}
