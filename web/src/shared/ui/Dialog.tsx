import { Dialog as Base } from "@base-ui/react/dialog";
import type { ReactNode } from "react";

type Props = { open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode };

/** Base UI giữ tiêu điểm trong hộp và trả về phần tử đã mở khi đóng. */
export function Dialog({ open, onClose, title, description, children }: Props) {
  return (
    <Base.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Base.Portal>
        <Base.Backdrop className="day fixed inset-0 bg-ink/70" />
        <Base.Popup className="fixed top-1/2 left-1/2 max-h-[calc(100dvh-32px)] w-[min(560px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-dialog border-t-12 border-safety bg-paper p-6 shadow-float">
          <Base.Title className="text-section font-bold break-words">{title}</Base.Title>
          {description && <Base.Description className="mt-2 break-words text-muted">{description}</Base.Description>}
          <div className="mt-4">{children}</div>
        </Base.Popup>
      </Base.Portal>
    </Base.Root>
  );
}
