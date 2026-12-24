import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { Page } from "@/shared/lib/types";
import { useCourse } from "./CoursePage";
import { useTitle } from "./format";
import { RegisterForm } from "./RegisterForm";
import { Received } from "./RegisterPage";
import type { CourseCardData } from "./types";
import { Helmet, HelmetRack, type HelmetKind } from "@/shared/ui/art/Helmet";
import { buttonClass } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Select } from "@/shared/ui/Select";
import "./home.css";

const RACK = { ready: 18, missing: 4, failed: 2 };
const GROUPS = ["ready", "missing", "failed"] as const;
const KINDS: HelmetKind[] = GROUPS.flatMap((kind) => Array<HelmetKind>(RACK[kind]).fill(kind));

function Intro({ page = false }: { page?: boolean }) {
  const [group, setGroup] = useState<HelmetKind | undefined>();
  const Title = page ? "h1" : "h2";
  return (
    <section className="bg-brand py-14 text-paper">
      <div className="mx-auto grid max-w-[1328px] items-center gap-x-16 gap-y-10 px-4 lg:grid-cols-[5fr_7fr] lg:px-14">
        <div>
          <Title className="title-display text-balance">{t("home.biz.title")}</Title>
          <p className="mt-4 text-lesson">{t("home.biz.lead")}</p>
          {page ? (
            <a href="#bao-gia" className={buttonClass("quiet", "mt-6")}>
              {t("home.biz.quote")}
            </a>
          ) : (
            <Link to="/doanh-nghiep" className={buttonClass("quiet", "mt-6")}>
              {t("home.biz.quote")}
            </Link>
          )}
        </div>
        <div data-show={group} className="rack-box min-w-0">
          <HelmetRack kinds={KINDS} />
          <div className="mt-6 flex flex-wrap gap-2">
            {GROUPS.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={group === g}
                onClick={() => setGroup(group === g ? undefined : g)}
                className="flex min-h-12 items-center gap-2 rounded-field border-2 border-steel px-3 font-semibold hover:border-paper aria-pressed:border-paper aria-pressed:bg-ink"
              >
                <Helmet kind={g} className="w-8" />
                {t(`home.biz.${g}`, { n: RACK[g] })}
              </button>
            ))}
          </div>
          <p role="status" className="mt-4 min-h-13">
            {t(group ? `home.biz.${group}Text` : "home.biz.all")}
          </p>
        </div>
      </div>
    </section>
  );
}

export const Business = () => <Intro />;

export function BusinessPage() {
  useTitle(t("home.nav.business"));
  const [params, setParams] = useSearchParams();
  const slug = params.get("khoa") ?? "";
  const { data, error, refetch } = useQuery({
    queryKey: ["catalog", "all"],
    queryFn: ({ signal }) => api<Page<CourseCardData>>("/catalog/courses?pageSize=100", { signal }),
  });
  const course = useCourse(slug).data;
  const [done, setDone] = useState<{ reference: string; email: string }>();
  return (
    <>
      <Intro page />
      <dl className="mx-auto grid max-w-[1328px] gap-8 px-4 py-12 md:grid-cols-[5fr_4fr_4fr] lg:gap-12 lg:px-14">
        {(["excel", "swap", "report"] as const).map((k) => (
          <div key={k}>
            <dt className="text-lesson font-bold">{t(`home.biz.${k}`)}</dt>
            <dd className="mt-1">{t(`home.biz.${k}Text`)}</dd>
          </div>
        ))}
      </dl>
      <section id="bao-gia" className="bg-surface py-12">
        <div className="mx-auto max-w-3xl px-4">
          {done ? (
            <Received {...done} company />
          ) : (
            <>
              <h2 className="title-page">{t("register.headCompany")}</h2>
              <p className="mt-2 mb-6">{t("register.leadCompany")}</p>
              {error && <ErrorState error={error} onRetry={() => void refetch()} />}
              <Select
                label={t("register.course")}
                value={slug}
                onChange={(e) => setParams(e.target.value ? { khoa: e.target.value } : {}, { replace: true, preventScrollReset: true })}
                options={[["", t("register.pickCourse")], ...(data?.items.map((c): [string, string] => [c.slug, c.title]) ?? [])]}
              />
              {course && (
                <div className="mt-6">
                  <RegisterForm key={slug} slug={slug} classes={course.classes} classId="" company onDone={(reference, email) => setDone({ reference, email })} />
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </>
  );
}
