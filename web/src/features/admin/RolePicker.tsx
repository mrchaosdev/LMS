import { t } from "@/shared/i18n";
import type { Role } from "@/shared/lib/types";
import { GRANTABLE, roleName } from "./roles";

type Props = { chosen: Set<Role>; onChange: (next: Set<Role>) => void; locked?: Role | undefined };

export function RolePicker({ chosen, onChange, locked }: Props) {
  const toggle = (role: Role) => {
    const next = new Set(chosen);
    if (!next.delete(role)) next.add(role);
    onChange(next);
  };
  return (
    <fieldset>
      <legend className="font-semibold">{t("admin.col.roles")}</legend>
      {GRANTABLE.map((role) => (
        <label key={role} className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="size-5 accent-brand" checked={chosen.has(role)} disabled={role === locked} onChange={() => toggle(role)} />
          {roleName(role)}
        </label>
      ))}
      {locked && <p className="text-table text-muted">{t("admin.roles.self")}</p>}
      <p className="text-table text-muted">{t("admin.employerNote")}</p>
    </fieldset>
  );
}
