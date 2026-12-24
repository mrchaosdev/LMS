import { useId, type TextareaHTMLAttributes } from "react";
import { INPUT } from "./Field";

type Props = TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; error?: string | undefined; hint?: string | undefined };

export function TextArea({ label, error, hint, className = "", rows = 4, ...rest }: Props) {
  const id = useId();
  const described = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ");
  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-table text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-table font-semibold text-bad" role="alert">
          {error}
        </p>
      )}
      <textarea id={id} rows={rows} className={`${INPUT} ${className}`} aria-invalid={error ? true : undefined} aria-describedby={described || undefined} {...rest} />
    </div>
  );
}
