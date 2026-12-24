import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { formatDate, t, todayInVietnam } from "@/shared/i18n";
import type { ClassDetail } from "@/shared/lib/types";
import { HelmetRack, type HelmetKind } from "@/shared/ui/art/Helmet";
import { Button } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody, type Step } from "@/shared/ui/PageBand";
import { AttendanceTab } from "./AttendanceTab";
import { EnrollTab } from "./EnrollTab";
import { EvidenceTab } from "./EvidenceTab";
import { GradingTab } from "./GradingTab";
import { InfoTab } from "./InfoTab";
import { useClass } from "./queries";
import { SubmissionsTab } from "./SubmissionsTab";
import { SurveyTab } from "./SurveyTab";
import { WaitlistTab } from "./WaitlistTab";
import { ReleaseDialog } from "./ReleaseDialog";

function stepsOf(c: ClassDetail): Step[] {
  const { enrolled, ready, held, released } = c.counts;
  const done = c.sessions.filter((s) => new Date(s.endsAt).getTime() < Date.now()).length;
  const list: (Omit<Step, "state"> & { finished: boolean })[] = [
    { label: t("cls.step.enroll"), note: t("cls.step.enroll.note", { n: enrolled, capacity: c.capacity }), finished: enrolled > 0 },
  ];
  if (c.kind === "scheduled")
    list.push({
      label: t("cls.step.sessions"),
      note: t("cls.step.sessions.note", { done, total: c.sessions.length }),
      finished: c.sessions.length > 0 && done === c.sessions.length,
    });
  list.push(
    { label: t("cls.step.ready"), note: t("cls.step.ready.note", { n: ready + released, total: enrolled }), finished: enrolled > 0 && held === 0 },
    { label: t("cls.step.release"), note: t("cls.step.release.note", { n: released, total: enrolled }), finished: enrolled > 0 && released === enrolled },
  );
  const now = list.findIndex((s) => !s.finished);
  return list.map(({ finished, ...step }, i) => ({ ...step, state: finished ? "done" : i === now ? "now" : "next" }));
}

export function ClassPage() {
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const [, setParams] = useSearchParams();
  const detail = useClass(id);
  const [releasing, setReleasing] = useState(false);
  const [released, setReleased] = useState("");
  const c = detail.data;

  if (!c)
    return <PageBody>{detail.error ? <ErrorState error={detail.error} onRetry={() => void detail.refetch()} /> : <Loading rows={6} />}</PageBody>;

  const cancelled = c.cancelled;
  const coordinator = c.myRoles.includes("coordinator");
  const instructor = c.myRoles.includes("instructor");
  const { enrolled, ready, released: out } = c.counts;
  const tabs = [
    { key: "bang-chung", label: t("cls.tab.evidence"), show: true },
    { key: "diem-danh", label: t("cls.tab.attendance"), show: c.kind === "scheduled" },
    { key: "cham-bai", label: t("cls.tab.grading"), show: instructor && !cancelled },
    { key: "bai-nop", label: t("cls.tab.submissions"), show: (instructor || coordinator) && c.criteria.some((x) => x.kind === "assignment") },
    { key: "ghi-danh", label: t("cls.tab.enroll"), show: coordinator && !cancelled },
    { key: "cho", label: t("cls.tab.waitlist"), show: coordinator && !cancelled },
    { key: "khao-sat", label: t("cls.tab.survey"), show: true },
    { key: "thong-tin", label: t("cls.tab.info"), show: true },
  ].filter((x) => x.show);
  const tab = tabs.find((x) => x.key === params.get("tab"))?.key ?? "bang-chung";
  const instructors = c.staff.filter((s) => s.role === "instructor").map((s) => s.fullName);
  // Giá mũ và các bước chỉ ở bảng bằng chứng; các phần khác cần nội dung nằm ngay trên màn hình.
  const overview = tab === "bang-chung";
  const kinds: HelmetKind[] = Array.from({ length: enrolled }, (_, i) => (i < ready + out ? "ready" : "missing"));

  return (
    <>
      <PageBand
        back={{ to: "/lop", label: t("cls.back") }}
        lead={c.courseTitle === c.title ? c.code : `${c.code}. ${c.courseTitle}`}
        title={c.title}
        meta={
          <>
            <p>
              {t(c.kind === "self_paced" ? "cls.enrollWindow" : "cls.dates", { from: formatDate(c.startsOn), to: formatDate(c.endsOn) })}
              {instructors.length > 0 ? `. ${t("cls.instructors", { names: instructors.join(", ") })}` : ""}
            </p>
            <p className="text-table">
              {t("cls.size", { enrolled, capacity: c.capacity })}
              {c.counts.reserved > 0 ? `. ${t("cls.reserved", { n: c.counts.reserved })}` : ""}
            </p>
          </>
        }
        {...(overview && !cancelled ? { steps: stepsOf(c) } : {})}
        aside={
          overview && !cancelled && enrolled > 0 ? (
            <>
              {/* Lớp quá đông thì giá mũ không đọc nổi, chỉ giữ câu chữ. */}
              {enrolled <= 32 && <HelmetRack key={out} kinds={kinds} className={`hidden w-full max-w-md md:block ${released ? "lift" : ""}`} />}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="max-w-[36ch] font-semibold">
                  {ready > 0 ? t("cls.band.ready", { ready, total: enrolled }) : t("cls.band.none", { released: out, total: enrolled })}
                </p>
                {coordinator && ready > 0 && (
                  <Button look="cta" onClick={() => setReleasing(true)}>
                    {t("cls.publish", { n: ready })}
                  </Button>
                )}
              </div>
            </>
          ) : undefined
        }
      />
      <nav aria-label={t("cls.tabs")} className="border-b border-line bg-paper">
        <ul className="mx-auto flex max-w-[1328px] flex-wrap px-2">
          {tabs.map((x) => (
            <li key={x.key}>
              <Link
                to={x.key === "bang-chung" ? `/lop/${id}` : `/lop/${id}?tab=${x.key}`}
                aria-current={tab === x.key ? "page" : undefined}
                preventScrollReset
                className="inline-flex min-h-12 items-center border-b-4 border-paper px-3 aria-[current=page]:border-ink aria-[current=page]:font-bold hover:bg-surface"
              >
                {x.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <PageBody>
        {cancelled && (
          <div className="grid gap-1 border-l-8 border-bad bg-paper p-4">
            <p className="text-section font-bold">{c.cancelledAt ? t("cls.cancelled.at", { date: formatDate(c.cancelledAt) }) : t("cls.cancelled.tag")}</p>
            {c.cancelReason && <p className="break-words">{t("cls.cancelled.reason", { reason: c.cancelReason })}</p>}
            <p>{t("cls.cancelled.locked")}</p>
          </div>
        )}
        {detail.error ? <ErrorState error={detail.error} onRetry={() => void detail.refetch()} /> : null}
        <p role="status" className={released ? "border-l-8 border-ok bg-paper p-4 font-semibold" : "sr-only"}>
          {released}
        </p>
        {tab === "bang-chung" && <EvidenceTab detail={c} />}
        {tab === "diem-danh" && <AttendanceTab detail={c} today={todayInVietnam()} />}
        {tab === "cham-bai" && <GradingTab classId={id} />}
        {tab === "ghi-danh" && <EnrollTab detail={c} />}
        {tab === "bai-nop" && <SubmissionsTab classId={id} />}
        {tab === "cho" && <WaitlistTab detail={c} />}
        {tab === "khao-sat" && <SurveyTab classId={id} />}
        {tab === "thong-tin" && <InfoTab detail={c} />}
      </PageBody>
      {coordinator && !cancelled && (
        <ReleaseDialog
          detail={c}
          open={releasing}
          onClose={() => setReleasing(false)}
          onDone={(message) => {
            setReleasing(false);
            setReleased(message);
            setParams({ state: "released" }, { preventScrollReset: true });
          }}
        />
      )}
    </>
  );
}
