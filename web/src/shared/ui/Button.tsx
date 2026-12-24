import type { ButtonHTMLAttributes } from "react";

const LOOK = {
  primary: "bg-brand text-paper hover:bg-brand-strong",
  quiet: "border border-control bg-paper text-ink hover:bg-surface",
} as const;

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof LOOK };

export function Button({ look = "quiet", className = "", type = "button", ...rest }: Props) {
  return (
    <button
      type={type}
      className={`min-h-11 rounded-field px-4 py-2 text-body font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:border-line disabled:bg-surface disabled:text-muted ${LOOK[look]} ${className}`}
      {...rest}
    />
  );
}
