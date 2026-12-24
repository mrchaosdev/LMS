import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from "react-router";
import { FIELDS } from "@/features/catalog/types";
import { SearchBox } from "@/features/catalog/SearchBox";
import { t, useLang } from "@/shared/i18n";
import { homeFor, LOGIN } from "@/shared/lib/routes";
import { useMe } from "@/shared/lib/session";
import { buttonClass } from "@/shared/ui/Button";
import { LangButton } from "./LangButton";
import { SkipLink } from "./SkipLink";

const LINKS = [
  ["/khoa-hoc", "home.nav.courses"],
  ["/lich-khai-giang", "home.nav.schedule"],
  ["/doanh-nghiep", "home.nav.business"],
  ["/tra-chung-chi", "home.nav.verify"],
] as const;

export function PublicLayout() {
  useLang();
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const { data: me } = useMe();
  useEffect(() => setOpen(false), [pathname, search]);
  const signedIn = me?.next === "done";
  const learner = signedIn && homeFor(me) === "/hoc";
  const ToggleIcon = open ? X : Menu;
  return (
    <>
      <SkipLink />
      <header className="relative z-10 border-b border-line bg-paper print:hidden" onKeyDown={(event) => event.key === "Escape" && setOpen(false)}>
        <div className="mx-auto flex min-h-18 max-w-[1328px] flex-wrap items-center gap-x-2 xl:flex-nowrap px-4 py-2 lg:px-14">
          <Link to="/" className="py-2 leading-tight font-bold max-xl:mr-auto max-sm:max-w-36 max-sm:text-table xl:flex-none">
            {t("app.full")}
          </Link>
          <div id="menu" className={`order-last w-full gap-x-2 pb-4 text-lesson xl:order-none xl:ml-4 xl:flex xl:w-auto xl:min-w-0 xl:flex-1 xl:items-center xl:pb-0 xl:text-body ${open ? "grid" : "hidden"}`}>
            <div className="max-xl:mb-2 xl:order-last xl:ml-auto xl:w-60 xl:min-w-0 xl:shrink">
              <SearchBox onDone={() => setOpen(false)} />
            </div>
            <nav aria-label={t("common.main")} className="grid xl:flex">
              {LINKS.map(([to, key]) => (
                <NavLink key={to} to={to} className="inline-flex min-h-12 items-center whitespace-nowrap underline-offset-4 hover:underline aria-[current=page]:font-semibold aria-[current=page]:underline xl:px-2">
                  {t(key)}
                </NavLink>
              ))}
            </nav>
            <LangButton className="justify-self-start max-xl:px-0" />
          </div>
          {pathname !== LOGIN && (
            <Link to={signedIn ? homeFor(me) : LOGIN} className={buttonClass("primary", "flex-none max-sm:px-3")}>
              {t(learner ? "home.nav.continue" : signedIn ? "common.workspace" : "common.login")}
            </Link>
          )}
          <button type="button" aria-expanded={open} aria-controls="menu" aria-label={t(open ? "home.nav.close" : "home.nav.open")} className="grid size-11 place-items-center rounded-field xl:hidden" onClick={() => setOpen(!open)}>
            <ToggleIcon aria-hidden="true" />
          </button>
        </div>
      </header>
      <main id="main">
        <Outlet />
      </main>
      <footer className="border-t-6 border-signal bg-ink text-paper print:hidden">
        <div className="mx-auto grid max-w-[1328px] grid-cols-2 gap-x-6 gap-y-8 px-4 py-12 md:grid-cols-[2fr_1fr_1fr] md:gap-x-12 lg:px-14">
          <div className="max-md:col-span-2">
            <p className="text-section font-bold">{t("app.full")}</p>
            <p className="mt-2 max-w-[44ch] text-steel">{t("home.footer.note")}</p>
          </div>
          <nav aria-label={t("catalog.by.field")}>
            <p className="font-bold">{t("catalog.by.field")}</p>
            {FIELDS.map((f) => (
              <Link key={f} to={`/khoa-hoc?field=${f}`} className="flex min-h-11 items-center underline-offset-4 lg:min-h-9 hover:underline">
                {t(`catalog.field.${f}`)}
              </Link>
            ))}
          </nav>
          <nav aria-label={t("common.footer")}>
            <p className="font-bold">{t("home.footer.more")}</p>
            {LINKS.map(([to, key]) => (
              <Link key={to} to={to} className="flex min-h-11 items-center underline-offset-4 lg:min-h-9 hover:underline">
                {t(key)}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
      <ScrollRestoration />
    </>
  );
}
