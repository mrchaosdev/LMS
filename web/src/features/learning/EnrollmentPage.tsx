import { Link, useParams, useSearchParams } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import type { MyEnrollmentDetail } from "@/shared/lib/types";
import { buttonClass } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { EvidenceTag, KindIcon } from "@/shared/ui/EvidenceTag";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { RequestButton } from "@/shared/ui/RequestButton";
import { SessionList } from "@/shared/ui/SessionList";
import { useMe } from "@/shared/lib/session";
import { Assignments } from "./Assignments";
import { ConditionPanel } from "./ConditionPanel";
import { Exams } from "./Exams";
import { Lessons } from "./Lessons";
import { isExpired, nextStep } from "./next";
import { useEnrollment } from "./queries";
import { Survey } from "./Survey";

function Conditions({ detail }: { detail: MyEnrollmentDetail }) {
  const [params, setParams] = useSearchParams();
  const open = params.get("dk");
  return (
    <section aria-labelledby="conditions">
      <h2 id="conditions" className="text-section">
        {t("enr.conditions")}
      </h2>
      <p className="max-w-[70ch] pb-2 text-table text-muted">{t("enr.conditionsHint")}</p>
      <ul className="bg-paper">
        {[...detail.criteria]
          .sort((a, b) => a.position - b.position)
          .map((c) => {
            const status = detail.evidence.find((e) => e.criterionId === c.id)?.status ?? "missing";
            return (
              <li key={c.id} className="border-b border-line">
                <button
                  type="button"
                  aria-expanded={open === c.id}
                  onClick={() => setParams(open === c.id ? {} : { dk: c.id }, { replace: true, preventScrollReset: true })}
                  className="flex min-h-14 w-full flex-wrap items-center gap-3 px-3 py-2 text-left hover:bg-selected"
                >
                  <KindIcon kind={c.kind} />
                  <span className="min-w-0 flex-1 basis-32 font-semibold break-words">
                    {c.label}
                    {!c.required && <span className="block text-table font-normal text-muted">{t("crit.optional")}</span>}
                  </span>
                  <EvidenceTag status={status} />
                </button>
                {open === c.id && <ConditionPanel detail={detail} criterion={c} status={status} />}
              </li>
            );
          })}
      </ul>
    </section>
  );
}

/** Khóa tiên quyết, giờ thi thêm, và những việc xin theo cả lớp. */
function Extras({ detail }: { detail: MyEnrollmentDetail }) {
  const name = useMe().data?.fullName ?? "";
  const missing = detail.requirements.filter((r) => !r.met);
  return (
    <>
      {missing.length > 0 && (
        <p className="border-l-8 border-signal bg-paper p-4 font-semibold break-words">{t("enr.requires", { list: missing.map((r) => r.title).join(", ") })}</p>
      )}
      {detail.extraPercent ? <p className="border-l-8 border-mid bg-paper p-4">{t("enr.extraTime", { percent: detail.extraPercent })}</p> : null}
      {(detail.canAskExtension || detail.certificateCode) && (
        <div className="flex flex-wrap items-center gap-3">
          {detail.canAskExtension && <RequestButton enrollmentId={detail.enrollmentId} kind="extension" label={t("ask.kind.extension")} subject={detail.classTitle} />}
          {detail.certificateCode && <RequestButton enrollmentId={detail.enrollmentId} kind="certificate_name" label={t("ask.kind.certificate_name")} subject={detail.courseTitle} name={name} />}
        </div>
      )}
    </>
  );
}

function Expiry({ expiresAt }: { expiresAt: string | null }) {
  if (!expiresAt) return null;
  const date = formatDate(expiresAt);
  if (isExpired(expiresAt)) return <p className="border-l-8 border-bad bg-paper p-4 font-semibold">{t("my.expired", { date })}</p>;
  const days = Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 86_400_000);
  return days <= 14 ? <p className="border-l-8 border-signal bg-paper p-4 font-semibold">{t("my.expiring", { days, date })}</p> : null;
}

export function EnrollmentPage() {
  const { enrollmentId = "" } = useParams();
  const query = useEnrollment(enrollmentId);
  const d = query.data;
  if (!d)
    return <PageBody>{query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={6} />}</PageBody>;
  const next = nextStep(d);
  // Việc nằm ngay trên trang này thì không cần nút dẫn về chính nó.
  const action = next.action && !next.action.to.startsWith(`/hoc/${d.enrollmentId}#`) && next.action.to !== `/hoc/${d.enrollmentId}` ? next.action : undefined;

  return (
    <>
      <PageBand
        back={{ to: "/hoc", label: t("my.back") }}
        lead={d.courseTitle}
        title={d.classTitle}
        meta={<p>{t("my.conditions", { done: d.done, total: d.total })}</p>}
        aside={
          <div className="grid justify-items-start gap-3">
            <p className="font-semibold text-signal">{t("my.next")}</p>
            <p className="text-question font-bold break-words">{next.text}</p>
            {action && (
              <Link to={action.to} className={buttonClass("cta")}>
                {action.label}
              </Link>
            )}
          </div>
        }
      />
      <PageBody>
        {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
        <Expiry expiresAt={d.expiresAt} />
        <Extras key={d.enrollmentId} detail={d} />
        <Survey key={d.enrollmentId} enrollmentId={d.enrollmentId} />
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="grid gap-8">
            <Conditions detail={d} />
            <Lessons detail={d} />
            <Assignments detail={d} />
          </div>
          <div className="grid gap-8">
            <Exams detail={d} />
            {d.sessions.length > 0 && (
              <section id="lich" aria-labelledby="schedule">
                <h2 id="schedule" className="pb-1 text-section">
                  {t("enr.sessions")}
                </h2>
                <SessionList sessions={[...d.sessions].sort((a, b) => a.startsAt.localeCompare(b.startsAt))} />
              </section>
            )}
          </div>
        </div>
      </PageBody>
    </>
  );
}
