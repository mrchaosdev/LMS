import type { ReactNode } from "react";
import { FactoryScene } from "@/shared/ui/art/FactoryScene";

/** Cổng nhà máy bên trái giữ nguyên qua các bước, chỉ tờ phiếu bên phải đổi. */
export function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid min-h-[calc(100dvh-72px)] md:grid-cols-2">
      <div className="hidden items-end overflow-hidden bg-selected md:flex" aria-hidden="true">
        <FactoryScene className="w-full" viewBox="395 0 660 500" preserveAspectRatio="xMidYMax meet" />
      </div>
      <div className="w-full max-w-md justify-self-center px-4 py-8 md:self-center md:px-8">
        <h1 className="title-page mb-4">{title}</h1>
        {children}
      </div>
    </div>
  );
}
