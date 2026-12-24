import { t } from "@/shared/i18n";
import type { Role, RoleGrant } from "@/shared/lib/types";

/** `employer` cần mã công ty, hợp đồng chưa có đường liệt kê công ty. */
export const GRANTABLE: Role[] = ["learner", "instructor", "coordinator", "course_owner", "finance", "admin"];

export const roleName = (role: Role) => t(`role.${role}`);

export const roleList = (roles: RoleGrant[]) => (roles.length ? [...new Set(roles.map((r) => roleName(r.role)))].join(", ") : t("admin.noRole"));

/** Giữ nguyên các vai trò không cấp được ở đây. */
export const toGrants = (current: RoleGrant[], chosen: Set<Role>): RoleGrant[] => [
  ...current.filter((r) => !GRANTABLE.includes(r.role)),
  ...GRANTABLE.filter((role) => chosen.has(role)).map((role) => ({ role })),
];
