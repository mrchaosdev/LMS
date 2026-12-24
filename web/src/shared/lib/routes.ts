import type { Me, Role } from "./types";

export const LOGIN = "/dang-nhap";

const ROLE_HOME: Partial<Record<Role, string>> = {
  learner: "/hoc",
  instructor: "/lop",
  coordinator: "/lop",
  course_owner: "/lop",
  employer: "/don",
  finance: "/dang-ky-hoc",
  admin: "/quan-tri/tong-quan",
};

export const homeFor = (me: Me) =>
  (me.roles.some((r) => r.role === "admin") ? ROLE_HOME.admin : me.roles.map((r) => ROLE_HOME[r.role]).find(Boolean)) ?? "/";

/** Chỉ nhận đường dẫn trong ứng dụng, để liên kết đăng nhập không đẩy sang trang khác. */
export const safeNext = (value: string | null) => (value && /^\/(?![/\\])[^\\]*$/.test(value) && !value.startsWith(LOGIN) ? value : null);

export function loginPath(from: string, secondStep = false) {
  const query = new URLSearchParams();
  if (secondStep) query.set("buoc", "2");
  if (safeNext(from) && from !== "/") query.set("tiep", from);
  const search = query.toString();
  return search ? `${LOGIN}?${search}` : LOGIN;
}
