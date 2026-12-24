import { Eye, EyeOff } from "lucide-react";
import { useState, type ComponentProps, type KeyboardEvent } from "react";
import { t } from "@/shared/i18n";
import { Field } from "@/shared/ui/Field";

/** Ô mật khẩu xem lại được trước khi gửi, có nhắc khi Caps Lock bật. */
export function PasswordField({ hint, ...rest }: Omit<ComponentProps<typeof Field>, "type">) {
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);
  const watch = (event: KeyboardEvent) => setCaps(event.getModifierState("CapsLock"));
  const Icon = shown ? EyeOff : Eye;
  return (
    <div className="grid grid-cols-[1fr_auto] items-end">
      <div className="col-span-2 col-start-1 row-start-1">
        <Field {...rest} type={shown ? "text" : "password"} className="pr-13" onKeyUp={watch} onKeyDown={watch} onBlur={() => setCaps(false)} />
      </div>
      <button
        type="button"
        aria-label={t(shown ? "auth.password.hide" : "auth.password.show")}
        aria-pressed={shown}
        className="col-start-2 row-start-1 grid size-11 place-items-center rounded-field text-muted hover:text-ink"
        onClick={() => setShown(!shown)}
      >
        <Icon className="size-5" aria-hidden="true" />
      </button>
      <p role="status" className="col-span-2 mt-1 text-table text-muted empty:hidden">
        {caps ? t("auth.password.caps") : hint}
      </p>
    </div>
  );
}
