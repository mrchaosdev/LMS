import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { Page } from "@/shared/lib/types";
import { ErrorState } from "@/shared/ui/ErrorState";
import { FactoryScene } from "@/shared/ui/art/FactoryScene";
import { useFieldCounts } from "./CatalogPage";
import { ClassRows } from "./ClassRows";
import { CourseCard, CourseCardSkeleton } from "./CourseCard";
import { Situation } from "./Situation";
import { FIELDS, LEVELS, type CatalogClass, type CourseCardData, type CourseField } from "./types";
import { Business } from "./Business";
import { Faq } from "./Faq";
import { SearchBox } from "./SearchBox";
import { Verify } from "./Verify";

const WRAP = "mx-auto max-w-[1328px] px-4 lg:px-14";
const MORE = "inline-flex min-h-11 items-center font-semibold underline decoration-2 underline-offset-4";
const POPULAR = ["ISO 9001", "ISO 45001", "HACCP", "IATF 16949"];

const tab = (on: boolean) => `min-h-11 rounded-field px-4 whitespace-nowrap font-semibold ${on ? "bg-ink text-paper" : "bg-surface hover:bg-selected"}`;

function Hero() {
  return (
    <section className="hero relative overflow-hidden bg-selected">
      <div className={`${WRAP} relative z-1 pt-8 lg:pt-12`}>
        <h1 className="title-display max-w-[20ch] text-balance">{t("home.title")}</h1>
        <p className="mt-4 max-w-[48ch] text-lesson">{t("home.lead")}</p>
        <div className="mt-6">
          <SearchBox large />
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-x-4">
          <span>{t("home.popular")}</span>
          {POPULAR.map((q) => (
            <Link key={q} to={`/khoa-hoc?q=${encodeURIComponent(q)}`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
              {q}
            </Link>
          ))}
        </p>
      </div>
      <FactoryScene viewBox="450 40 1002 430" className="hero-art" />
    </section>
  );
}

function Courses() {
  const [field, setField] = useState<CourseField | "">("");
  const counts = useFieldCounts().data;
  const { data, error, refetch } = useQuery({
    queryKey: ["catalog", "home", field],
    queryFn: ({ signal }) => api<Page<CourseCardData>>(`/catalog/courses?pageSize=20${field && `&field=${field}`}`, { signal }),
  });
  const all = counts?.reduce((n, c) => n + c.count, 0);
  return (
    <section className={`${WRAP} py-14`}>
      <h2 className="title-page">{t("home.courses")}</h2>
      <div role="group" aria-label={t("catalog.by.field")} className="mt-5 flex gap-2 overflow-x-auto p-1">
        <button type="button" aria-pressed={field === ""} className={tab(field === "")} onClick={() => setField("")}>
          {t("catalog.all")}
        </button>
        {FIELDS.map((f) => (
          <button key={f} type="button" aria-pressed={field === f} className={tab(field === f)} onClick={() => setField(f)}>
            {t(`catalog.field.${f}`)}
          </button>
        ))}
      </div>
      {error ? (
        <div className="mt-8">
          <ErrorState error={error} onRetry={() => void refetch()} />
        </div>
      ) : (
        <ul className="mt-7 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {data
            ? data.items.slice(0, 8).map((c) => (
                <li key={c.slug} className="max-sm:nth-[n+5]:hidden">
                  <CourseCard course={c} />
                </li>
              ))
            : [1, 2, 3, 4].map((n) => (
                <li key={n}>
                  <CourseCardSkeleton />
                </li>
              ))}
        </ul>
      )}
      <Link to={field ? `/khoa-hoc?field=${field}` : "/khoa-hoc"} className={`${MORE} mt-6`}>
        {field ? t("home.moreField", { field: t(`catalog.field.${field}`).toLowerCase() }) : all ? t("home.moreAll", { n: all }) : t("catalog.seeAll")}
      </Link>
    </section>
  );
}

const STEP = { foundation: "bg-sky md:mt-24", practitioner: "bg-noon md:mt-12", lead: "bg-dusk" } as const;

/** Ba bậc, màu trùng với màu trời trên bìa khóa cùng cấp độ. */
function Levels() {
  return (
    <section className={`${WRAP} py-14`}>
      <h2 className="title-page">{t("home.levels")}</h2>
      <p className="mt-2 max-w-[62ch] text-lesson">{t("home.levelsLead")}</p>
      <ol className="mt-8 grid md:grid-cols-3">
        {LEVELS.map((l) => (
          <li key={l} className={`flex flex-col p-6 ${STEP[l]}`}>
            <h3 className="text-question font-bold">{t(`catalog.level.${l}`)}</h3>
            <p className="mt-2">{t(`home.level.${l}`)}</p>
            <p className="mt-3 text-table font-semibold">{t(`home.level.${l}.for`)}</p>
            <Link to={`/khoa-hoc?level=${l}`} className={`${MORE} mt-auto pt-4`}>
              {t("home.levelGo", { level: t(`catalog.level.${l}`).toLowerCase() })}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Upcoming() {
  const { data } = useQuery({ queryKey: ["catalog", "upcoming"], queryFn: ({ signal }) => api<Page<CatalogClass>>("/catalog/classes?pageSize=20", { signal }) });
  if (!data?.items.length) return null;
  return (
    <section className={`${WRAP} py-14`}>
      <h2 className="title-page mb-6">{t("home.upcoming")}</h2>
      <ClassRows rows={data.items.slice(0, 5)} />
      <Link to="/lich-khai-giang" className={`${MORE} mt-4`}>
        {t("home.moreClasses", { n: data.total })}
      </Link>
    </section>
  );
}

function Try() {
  const [field, setField] = useState<CourseField>("food");
  const next = FIELDS[(FIELDS.indexOf(field) + 1) % FIELDS.length] ?? "quality";
  return (
    <section className="bg-surface py-14">
      <div className={WRAP}>
        <h2 className="title-page">{t("home.try")}</h2>
        <p className="mt-2 mb-6 max-w-[62ch] text-lesson">{t("home.tryLead")}</p>
        <Situation key={field} field={field} />
        <div className="mt-4 flex flex-wrap gap-x-8">
          <button type="button" className={MORE} onClick={() => setField(next)}>
            {t("home.tryNext", { field: t(`catalog.field.${next}`).toLowerCase() })}
          </button>
          <Link to={`/khoa-hoc?field=${field}`} className={MORE}>
            {t("home.moreField", { field: t(`catalog.field.${field}`).toLowerCase() })}
          </Link>
        </div>
      </div>
    </section>
  );
}

export function HomePage() {
  return (
    <>
      <Hero />
      <Courses />
      <Try />
      <Upcoming />
      <Levels />
      <Verify />
      <Business />
      <Faq />
    </>
  );
}
