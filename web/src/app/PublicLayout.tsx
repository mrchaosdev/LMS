import { Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, Outlet, ScrollRestoration, useLocation } from "react-router";
import { t, useLang } from "@/shared/i18n";
import { homeFor, LOGIN } from "@/shared/lib/routes";
import { useMe } from "@/shared/lib/session";
import { LangButton } from "./LangButton";
import { SkipLink } from "./SkipLink";

const SECTIONS = [
  ["linh-vuc", "home.nav.courses"],
  ["lich", "home.nav.schedule"],
  ["doanh-nghiep", "home.nav.business"],
  ["xac-minh", "home.nav.verify"],
] as const;

export function PublicLayout() {
  useLang();
  const { pathname, hash } = useLocation();
  const onHome = pathname === "/";
  const [open, setOpen] = useState(false);
  const { data: me } = useMe();
  useEffect(() => setOpen(false), [pathname, hash]);
  // Trên trang chủ dùng neo thường để hoạt cảnh đón được cú bấm.
  const anchors = SECTIONS.map(([id, key]) => (
    <a key={id} href={onHome ? `#${id}` : `/#${id}`} onClick={() => setOpen(false)} className="rounded-field py-3 whitespace-nowrap hover:underline xl:px-3">
      {t(key)}
    </a>
  ));
  const signedIn = me?.next === "done";
  const ToggleIcon = open ? X : Menu;
  return (
    <>
      <SkipLink />
      <header
        className={`flex min-h-18 flex-wrap items-center gap-x-2 px-4 py-2 xl:gap-x-4 lg:px-14 ${onHome ? "absolute inset-x-0 top-0 z-10" : "bg-paper"} ${open ? "bg-paper shadow-float" : ""}`}
        onKeyDown={(event) => event.key === "Escape" && setOpen(false)}
      >
        <Link to="/" className="mr-auto max-w-36 py-2 leading-tight font-bold sm:max-w-none">
          {t("app.full")}
        </Link>
        <nav id="menu" aria-label={t("common.main")} className={`order-last w-full flex-col pb-4 text-lesson xl:order-none xl:flex xl:w-auto xl:flex-row xl:gap-x-2 xl:pb-0 xl:text-body ${open ? "flex" : "hidden"}`}>
          {anchors}
          <LangButton className="self-start px-0 xl:self-auto xl:px-3" />
        </nav>
        {pathname !== LOGIN && (
          <Link to={signedIn ? homeFor(me) : LOGIN} className="inline-flex min-h-11 items-center rounded-field bg-ink px-4 font-semibold text-paper hover:bg-brand">
            {signedIn ? t("common.workspace") : t("common.login")}
          </Link>
        )}
        <button type="button" aria-expanded={open} aria-controls="menu" aria-label={t(open ? "home.nav.close" : "home.nav.open")} className="grid size-11 place-items-center rounded-field xl:hidden" onClick={() => setOpen(!open)}>
          <ToggleIcon aria-hidden="true" />
        </button>
      </header>
      <main id="main">
        <Outlet />
      </main>
      <footer className="bg-ink px-4 py-12 text-paper lg:px-14">
        <div className="mx-auto max-w-[1280px]">
          <p className="text-section font-bold">{t("app.full")}</p>
          <nav aria-label={t("common.footer")} className="my-3 flex flex-wrap gap-x-6 lg:-ml-3 lg:gap-x-2">
            {anchors}
          </nav>
          <p className="text-steel">{t("home.footer.note")}</p>
        </div>
      </footer>
      <ScrollRestoration />
    </>
  );
}
