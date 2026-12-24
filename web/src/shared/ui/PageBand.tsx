import type { ReactNode } from "react";
import { Link } from "react-router";
import { t } from "@/shared/i18n";

export type Step = { label: string; note: string; state: "done" | "now" | "next" };

type Props = {
  title: string;
  lead?: string | undefined;
  meta?: ReactNode;
  back?: { to: string; label: string };
  steps?: Step[];
  aside?: ReactNode;
};

const DOT = { done: "bg-steel", now: "bg-safety", next: "border-2 border-steel bg-brand" } as const;

/** Dải tên của một trang việc: tên, các bước, và bên phải là kết luận kèm nút chính. */
export function PageBand({ title, lead, meta, back, steps, aside }: Props) {
  return (
    <div className="border-b-6 border-signal bg-brand text-paper print:hidden">
      <div className={`mx-auto grid max-w-[1328px] gap-6 px-4 py-5 ${aside ? "lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)] lg:items-end" : ""}`}>
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
          {back && (
            <Link to={back.to} className="inline-flex min-h-11 items-center justify-self-start underline underline-offset-4">
              {back.label}
            </Link>
          )}
          {lead && <p className="text-table font-semibold break-words">{lead}</p>}
          <h1 className="title-page text-balance break-words">{title}</h1>
          {meta && <div className="break-words">{meta}</div>}
          {steps && (
            <ol aria-label={t("steps.label")} className="mt-4 grid auto-cols-fr grid-flow-col max-md:grid-flow-row max-md:grid-cols-2 max-md:gap-y-4">
              {steps.map((step) => (
                <li key={step.label} aria-current={step.state === "now" ? "step" : undefined} className="min-w-0 border-t-4 border-mid pr-3 text-table">
                  <span className={`-mt-2.5 mb-2 block size-4 rounded-full ${DOT[step.state]}`} aria-hidden="true" />
                  <b className={`block text-body break-words ${step.state === "now" ? "text-signal" : ""}`}>{step.label}</b>
                  <span>{step.note}</span>
                  <span className="sr-only">. {t(`steps.${step.state}`)}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
        {aside && <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">{aside}</div>}
      </div>
    </div>
  );
}

/** Thân trang đi kèm PageBand, cùng bề rộng. */
export function PageBody({ children }: { children: ReactNode }) {
  return <div className="mx-auto grid max-w-[1328px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6">{children}</div>;
}
