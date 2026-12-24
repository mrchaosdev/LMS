import type { Key } from "@/shared/i18n";
import type { Role } from "@/shared/lib/types";

type Item = { to: string; label: Key };

const classes: Item[] = [{ to: "/lop", label: "nav.classes" }];

/** Chỉ là gợi ý đường đi. Quyền do máy chủ kiểm trên từng bản ghi. */
export const NAV: Record<Role, Item[]> = {
  learner: [
    { to: "/hoc", label: "nav.myClasses" },
    { to: "/chung-chi", label: "nav.certificates" },
  ],
  instructor: classes,
  coordinator: classes,
  course_owner: classes,
  employer: [],
  finance: [],
  admin: [
    { to: "/quan-tri/tong-quan", label: "nav.overview" },
    { to: "/lop", label: "nav.classes" },
    { to: "/quan-tri", label: "nav.accounts" },
    { to: "/quan-tri/chung-chi", label: "nav.certificates" },
    { to: "/quan-tri/viec-loi", label: "nav.jobs" },
    { to: "/quan-tri/nhat-ky", label: "nav.audit" },
  ],
};

export const owns = (role: Role, path: string) => NAV[role].some((i) => path === i.to || path.startsWith(`${i.to}/`));

/** Tên trang theo mục điều hướng khớp dài nhất. */
export const titleFor = (path: string) =>
  Object.values(NAV)
    .flat()
    .filter((i) => path === i.to || path.startsWith(`${i.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0]?.label;
