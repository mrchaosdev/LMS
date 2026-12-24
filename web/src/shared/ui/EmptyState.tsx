import type { ReactNode } from "react";
import { Helmet } from "./art/Helmet";

type Props = { title: string; hint?: string; action?: ReactNode };

export function EmptyState({ title, hint, action }: Props) {
  return (
    <div className="grid justify-items-start gap-2 py-8">
      <span className="rounded-field bg-brand p-3">
        <Helmet kind="missing" className="w-16" />
      </span>
      <p className="text-section font-bold">{title}</p>
      {hint && <p className="max-w-[60ch] text-muted">{hint}</p>}
      {action}
    </div>
  );
}
