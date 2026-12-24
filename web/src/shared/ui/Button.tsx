import type { ButtonHTMLAttributes } from "react";

const LOOK = {
  cta: "bg-safety text-ink hover:bg-signal",
  primary: "bg-brand text-paper hover:bg-brand-strong",
  quiet: "border border-control bg-paper text-ink hover:bg-surface",
} as const;

export type Look = keyof typeof LOOK;

/** Dùng cho cả button và liên kết trông như nút. */
export const buttonClass = (look: Look = "quiet", className = "") =>
  `inline-flex min-h-11 items-center justify-center rounded-field px-4 py-2 text-body font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:border disabled:border-line disabled:bg-surface disabled:text-muted ${LOOK[look]} ${className}`;

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { look?: Look };

export function Button({ look, className, type = "button", ...rest }: Props) {
  return <button type={type} className={buttonClass(look, className)} {...rest} />;
}
