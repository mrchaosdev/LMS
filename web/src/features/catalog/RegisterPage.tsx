import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { ApiError } from "@/shared/lib/api";
import { buttonClass } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { CourseMissing, useCourse } from "./CoursePage";
import { FieldArt } from "./FieldArt";
import { money, useTitle } from "./format";
import { RegisterForm } from "./RegisterForm";

/** Đã gửi: mã giữ lại, việc gì xảy ra tiếp, và lối đi tiếp. */
export function Received({ reference, email, company }: { reference: string; email: string; company: boolean }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <div className="border-l-12 border-ok pl-6">
      <h1 ref={title} tabIndex={-1} className="title-page">
        {t(company ? "register.doneCompany" : "register.done")}
      </h1>
      <p className="mt-4">
        {t("register.reference")} <b className="block text-question tabular-nums">{reference}</b>
      </p>
      <ol className="mt-6 grid list-decimal gap-2 pl-5">
        <li>{t("register.next1", { email })}</li>
        <li>{t(company ? "register.next2Company" : "register.next2")}</li>
        <li>{t(company ? "register.next3Company" : "register.next3")}</li>
      </ol>
      <Link to="/khoa-hoc" className={buttonClass("primary", "mt-8")}>
        {t("catalog.seeAll")}
      </Link>
    </div>
  );
}

export function RegisterPage() {
  const { slug = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const company = params.get("cho") === "cong-ty";
  const { data: c, error, refetch } = useCourse(slug);
  const [done, setDone] = useState<{ reference: string; email: string }>();
  useTitle(c && t("register.title", { course: c.title }));
  if (error instanceof ApiError && error.status === 404) return <CourseMissing />;
  if (!c) return <div className="mx-auto max-w-3xl px-4 py-10">{error ? <ErrorState error={error} onRetry={() => void refetch()} /> : <Loading rows={6} />}</div>;
  const choose = (forCompany: boolean) =>
    setParams(
      (p) => {
        if (forCompany) p.set("cho", "cong-ty");
        else p.delete("cho");
        return p;
      },
      { replace: true, preventScrollReset: true },
    );
  const wanted = c.classes.find((k) => k.classId === params.get("lop") && k.seats !== "full")?.classId ?? "";
  return (
    <div className="mx-auto grid max-w-[1120px] gap-x-14 gap-y-8 px-4 py-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="min-w-0">
        {done ? (
          <Received {...done} company={company} />
        ) : (
          <>
            <Link to={`/khoa-hoc/${slug}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
              {t("register.back")}
            </Link>
            <h1 className="title-page">{t(company ? "register.headCompany" : "register.head")}</h1>
            <p className="mt-2 max-w-[62ch]">{t(company ? "register.leadCompany" : "register.lead")}</p>
            <div role="group" aria-label={t("register.for")} className="my-6 inline-flex rounded-field border border-ink">
              {[false, true].map((v) => (
                <button key={String(v)} type="button" aria-pressed={company === v} onClick={() => choose(v)} className="min-h-11 px-4 font-semibold aria-pressed:bg-ink aria-pressed:text-paper">
                  {t(v ? "register.forCompany" : "register.forMe")}
                </button>
              ))}
            </div>
            <RegisterForm slug={slug} classes={c.classes} classId={wanted} company={company} onDone={(reference, email) => setDone({ reference, email })} />
          </>
        )}
      </div>
      <aside className="max-lg:order-first">
        <div className="flex gap-4 border-b border-line pb-4 lg:sticky lg:top-6 lg:grid">
          <FieldArt field={c.field} level={c.level} className="aspect-video w-32 flex-none rounded-field lg:w-full" />
          <div>
            <p className="font-bold">{c.title}</p>
            <p className="text-table text-muted">
              {t(`catalog.level.${c.level}`)}, {t("catalog.hours", { h: c.hours })}
            </p>
            <p className="mt-1 text-lesson font-bold tabular-nums">{money(c.priceVnd)}</p>
          </div>
        </div>
      </aside>
    </div>
  );
}
