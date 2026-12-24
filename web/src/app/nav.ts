import type { Key } from "@/shared/i18n";
import type { Role } from "@/shared/lib/types";

type Item = { to: string; label: Key };

const classes: Item[] = [{ to: "/lop", label: "nav.classes" }];

const registrations: Item = { to: "/dang-ky-hoc", label: "nav.registrations" };
const orders: Item = { to: "/don", label: "nav.orders" };
const organizations: Item = { to: "/doanh-nghiep-khach", label: "nav.organizations" };
const courses: Item = { to: "/danh-muc", label: "nav.courses" };
const reviews: Item = { to: "/duyet", label: "nav.reviews" };
const requestQueue: Item = { to: "/xu-ly-yeu-cau", label: "nav.requestQueue" };
const pathAdmin: Item = { to: "/quan-ly-lo-trinh", label: "nav.pathAdmin" };

/** Chỉ là gợi ý đường đi. Quyền do máy chủ kiểm trên từng bản ghi. */
export const NAV: Record<Role, Item[]> = {
  learner: [
    { to: "/hoc", label: "nav.myClasses" },
    { to: "/lo-trinh", label: "nav.paths" },
    { to: "/ghi-chu", label: "nav.notes" },
    { to: "/ho-so", label: "nav.transcript" },
    { to: "/chung-chi", label: "nav.certificates" },
    { to: "/nhan-xet", label: "nav.peer" },
    { to: "/yeu-cau", label: "nav.requests" },
    { to: "/khoa-hoc", label: "nav.findCourses" },
  ],
  instructor: classes,
  coordinator: [...classes, registrations, requestQueue, pathAdmin],
  course_owner: [...classes, courses, reviews],
  employer: [orders],
  finance: [orders, organizations, registrations],
  admin: [
    { to: "/quan-tri/tong-quan", label: "nav.overview" },
    orders,
    organizations,
    registrations,
    { to: "/lop", label: "nav.classes" },
    requestQueue,
    pathAdmin,
    courses,
    reviews,
    { to: "/quan-tri", label: "nav.accounts" },
    { to: "/quan-tri/chung-chi", label: "nav.certificates" },
    { to: "/quan-tri/viec-loi", label: "nav.jobs" },
    { to: "/quan-tri/nhat-ky", label: "nav.audit" },
  ],
};

export const owns = (role: Role, path: string) => NAV[role].some((i) => path === i.to || path.startsWith(`${i.to}/`) || (i.to === "/danh-muc" && path.startsWith("/khoa/")));

/** Tên trang theo mục điều hướng khớp dài nhất. */
export const titleFor = (path: string) =>
  Object.values(NAV)
    .flat()
    .filter((i) => path === i.to || path.startsWith(`${i.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0]?.label;
