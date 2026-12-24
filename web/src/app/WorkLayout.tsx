import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router";
import { FirstWelcome } from "@/features/account/Welcome";
import { LogoutButton } from "@/features/auth/LogoutButton";
import { usePreferences } from "@/shared/lib/prefs";
import { t, useLang } from "@/shared/i18n";
import type { Me, Role } from "@/shared/lib/types";
import { LangButton } from "./LangButton";
import { NAV, owns, titleFor } from "./nav";
import { RequireSession } from "./RequireSession";
import { SkipLink } from "./SkipLink";

/** Áp tùy chọn hiển thị ở các khung không có lời chào. */
function Applied() {
  usePreferences();
  return null;
}

function Shell({ me }: { me: Me }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [picked, setPicked] = useState<Role>();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  // Quản trị đứng trước: thanh điều hướng của quản trị đã gồm cả lớp học.
  const roles = [...new Set(me.roles.map((r) => r.role))].filter((r) => NAV[r].length > 0).sort((a, b) => Number(b === "admin") - Number(a === "admin"));
  const active = picked && owns(picked, pathname) ? picked : (roles.find((r) => owns(r, pathname)) ?? picked ?? roles[0]);
  const title = titleFor(pathname);
  // Lớp học, đơn và trang học viên tự vẽ dải tên của mình (PageBand).
  const ownBand = /^\/(hoc($|\/)|lop\/.|don\/.|khoa\/.|doanh-nghiep-khach\/.|xu-ly-yeu-cau\/.|nhan-xet\/.|quan-ly-lo-trinh|tai-khoan)/.test(pathname);
  const change = (role: Role) => {
    setPicked(role);
    const home = NAV[role][0];
    if (home && !owns(role, pathname)) void navigate(home.to);
  };
  const ToggleIcon = open ? X : Menu;
  const account = (
    <>
      {roles.length > 1 && (
        <select aria-label={t("nav.role")} className="min-h-11 rounded-field bg-paper px-2 text-ink" value={active} onChange={(e) => change(e.target.value as Role)}>
          {roles.map((role) => (
            <option key={role} value={role}>
              {t(`role.${role}`)}
            </option>
          ))}
        </select>
      )}
      <LangButton />
      <LogoutButton />
    </>
  );
  return (
    <div className="min-h-dvh bg-surface">
      <SkipLink />
      <header className="day @container bg-ink text-paper print:hidden" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
        <div className="mx-auto max-w-[1328px] px-4">
          <div className="flex min-h-14 items-center gap-x-3 py-1">
            <Link to="/" className="mr-auto py-2 font-bold max-sm:text-table">
              {t("app.full")}
            </Link>
            <Link to="/tai-khoan" aria-label={t("account.open", { name: me.fullName })} className="inline-flex min-h-11 max-w-48 items-center underline underline-offset-4 @max-5xl:hidden">
              <span className="truncate">{me.fullName}</span>
            </Link>
            <span className="flex items-center gap-x-3 @max-5xl:hidden">{account}</span>
            <button type="button" aria-expanded={open} aria-controls="viec" aria-label={t(open ? "home.nav.close" : "home.nav.open")} className="grid size-11 place-items-center rounded-field hover:bg-brand @5xl:hidden" onClick={() => setOpen(!open)}>
              <ToggleIcon aria-hidden="true" />
            </button>
          </div>
          <div id="viec" className={`${open ? "grid gap-3 pb-4" : "hidden"} @5xl:block`}>
            <nav aria-label={t("common.main")} className="grid gap-1 @5xl:-mx-3 @5xl:flex @5xl:flex-wrap">
              {active &&
                NAV[active].map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/quan-tri"}
                    className="inline-flex min-h-11 items-center rounded-t-field px-3 whitespace-nowrap hover:bg-brand aria-[current=page]:bg-brand aria-[current=page]:font-semibold aria-[current=page]:text-signal @max-5xl:rounded-field"
                  >
                    {t(item.label)}
                  </NavLink>
                ))}
            </nav>
            <div className="flex flex-wrap items-center gap-3 border-t border-mid pt-3 @5xl:hidden">
              <Link to="/tai-khoan" aria-label={t("account.open", { name: me.fullName })} className="flex min-h-11 w-full items-center font-semibold break-words underline underline-offset-4">
                {me.fullName}
              </Link>
              {account}
            </div>
          </div>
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
      <FirstWelcome name={me.fullName} learner={me.roles.every((r) => r.role === "learner")} />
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
          <Applied />
          <Outlet />
        </main>
      )}
    </RequireSession>
  );
}

/** Học bài: bài học chiếm trọn màn hình dưới một dải tên mỏng. */
export function LessonLayout() {
  useLang();
  return (
    <RequireSession>
      {() => (
        <main id="main" className="flex min-h-dvh flex-col bg-surface">
          <Applied />
          <Outlet />
        </main>
      )}
    </RequireSession>
  );
}
