import { useId, type SelectHTMLAttributes } from "react";
import { INPUT } from "./Field";

type Props = SelectHTMLAttributes<HTMLSelectElement> & { label: string; options: [value: string, text: string][] };

export function Select({ label, options, ...rest }: Props) {
  const id = useId();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1">
      <label htmlFor={id} className="font-semibold">
        {label}
      </label>
      <select id={id} className={INPUT} {...rest}>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}
