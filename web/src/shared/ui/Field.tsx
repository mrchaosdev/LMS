import { useId, type InputHTMLAttributes, type Ref } from "react";

export const INPUT = "min-h-11 w-full min-w-0 rounded-field border border-control bg-paper px-3 py-2 text-body text-ink aria-invalid:border-bad";

type Props = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  ref?: Ref<HTMLInputElement>;
};

export function Field({ label, error, hint, className = "", ...rest }: Props) {
  const id = useId();
  const described = [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      {error && (
        <p id={`${id}-error`} className="text-table font-semibold text-bad" role="alert">
          {error}
        </p>
      )}
      <input id={id} className={`${INPUT} ${className}`} aria-invalid={error ? true : undefined} aria-describedby={described || undefined} {...rest} />
      {hint && (
        <p id={`${id}-hint`} className="text-table text-muted">
          {hint}
        </p>
      )}
    </div>
  );
}
