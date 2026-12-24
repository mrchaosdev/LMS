import { useState } from "react";
import { NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router";
import { LogoutButton } from "@/features/auth/LogoutButton";
import { t, useLang } from "@/shared/i18n";
import type { Me, Role } from "@/shared/lib/types";
import { LangButton } from "./LangButton";
import { NAV, owns, titleFor } from "./nav";
import { RequireSession } from "./RequireSession";
import { SkipLink } from "./SkipLink";

function Shell({ me }: { me: Me }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [picked, setPicked] = useState<Role>();
  // Quản trị đứng trước: thanh điều hướng của quản trị đã gồm cả lớp học.
  const roles = [...new Set(me.roles.map((r) => r.role))].filter((r) => NAV[r].length > 0).sort((a, b) => Number(b === "admin") - Number(a === "admin"));
  const active = picked && owns(picked, pathname) ? picked : (roles.find((r) => owns(r, pathname)) ?? picked ?? roles[0]);
  const title = titleFor(pathname);
  // Lớp học và trang học viên tự vẽ dải tên của mình (PageBand).
  const ownBand = /^\/(hoc($|\/)|lop\/.)/.test(pathname);
  const change = (role: Role) => {
    setPicked(role);
    const home = NAV[role][0];
    if (home && !owns(role, pathname)) void navigate(home.to);
  };
  return (
    <div className="min-h-dvh bg-surface">
      <SkipLink />
      <header className="bg-ink text-paper print:hidden">
        <div className="mx-auto flex max-w-[1328px] flex-wrap items-center gap-x-4 px-4 py-2">
          <span className="mr-auto py-2 font-bold">
            <span className="md:hidden">{t("app.name")}</span>
            <span className="max-md:hidden">{t("app.full")}</span>
          </span>
          <nav aria-label={t("common.main")} className="order-3 flex w-full flex-wrap gap-1 max-md:text-table lg:order-none lg:w-auto">
            {active &&
              NAV[active].map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === "/quan-tri"}
                  className="inline-flex min-h-11 items-center rounded-field px-2 md:px-3 hover:bg-brand aria-[current=page]:bg-paper aria-[current=page]:font-semibold aria-[current=page]:text-ink"
                >
                  {t(item.label)}
                </NavLink>
              ))}
          </nav>
          {roles.length > 1 && (
            <select aria-label={t("nav.role")} className="min-h-11 rounded-field bg-paper px-2 text-ink" value={active} onChange={(e) => change(e.target.value as Role)}>
              {roles.map((role) => (
                <option key={role} value={role}>
                  {t(`role.${role}`)}
                </option>
              ))}
            </select>
          )}
          <span className="max-w-48 truncate max-md:hidden">{me.fullName}</span>
          <LangButton />
          <LogoutButton />
        </div>
      </header>
      {ownBand ? (
        <main id="main">
          <Outlet />
        </main>
      ) : (
        <>
          <div className="border-b-6 border-signal bg-brand text-paper print:hidden">
            <div className="mx-auto max-w-[1328px] px-4 py-6">{title ? <h1 className="title-page">{t(title)}</h1> : <p className="title-page">{t("app.name")}</p>}</div>
          </div>
          <main id="main" className="mx-auto max-w-[1328px] px-4 py-6">
            <Outlet />
          </main>
        </>
      )}
      <ScrollRestoration />
    </div>
  );
}

export function WorkLayout() {
  useLang();
  return <RequireSession>{(me) => <Shell me={me} />}</RequireSession>;
}

/** Làm bài thi: không điều hướng, không hình, chỉ câu hỏi. */
export function ExamLayout() {
  useLang();
  return (
    <RequireSession>
      {() => (
        <main id="main" className="exam min-h-dvh bg-surface px-4 py-6">
          <Outlet />
        </main>
      )}
    </RequireSession>
  );
}
