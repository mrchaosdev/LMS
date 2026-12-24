import { Link, useLocation } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import type { MyEnrollment, MyEnrollmentDetail } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { buttonClass } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { EVIDENCE_LOOK, KindIcon } from "@/shared/ui/EvidenceTag";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Meter } from "@/shared/ui/Meter";
import { PageBody } from "@/shared/ui/PageBand";
import { Pager } from "@/shared/ui/Pager";
import { nextStep } from "./next";
import { Recerts } from "./Recerts";
import { useActive, useDetails } from "./queries";

function Conditions({ detail }: { detail: MyEnrollmentDetail }) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fit,minmax(96px,1fr))] gap-1">
      {[...detail.criteria]
        .sort((a, b) => a.position - b.position)
        .map((c) => {
          const status = detail.evidence.find((e) => e.criterionId === c.id)?.status ?? "missing";
          return (
            <li key={c.id} className="flex flex-col gap-1 text-table">
              <KindIcon kind={c.kind} className="size-8" />
              <span className="break-words">{c.label}</span>
              <Link
                to={`/hoc/${detail.enrollmentId}?dk=${c.id}`}
                aria-label={`${c.label}: ${t(`ev.${status}`)}`}
                className={`mt-auto flex min-h-11 items-center rounded-field px-2 ${EVIDENCE_LOOK[status]}`}
              >
                {t(`ev.${status}`)}
              </Link>
            </li>
          );
        })}
    </ul>
  );
}

function Active({ item, detail }: { item: MyEnrollment; detail: MyEnrollmentDetail | undefined }) {
  return (
    <li className="grid gap-4 border-b border-line bg-paper p-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-8">
      <div className="grid min-w-0 content-start gap-2">
        <Link to={`/hoc/${item.enrollmentId}`} className="text-section font-bold break-words underline-offset-4 hover:underline">
          {item.classTitle}
        </Link>
        <p className="break-words text-muted">{item.courseTitle}</p>
        <p className="text-table">
          {item.expiresAt
            ? t("my.until", { date: formatDate(item.expiresAt) })
            : t("cls.dates", { from: formatDate(item.startsOn), to: formatDate(item.endsOn) })}
        </p>
        <Meter value={item.done} max={item.total} />
        <p className="text-table">{t("my.conditions", { done: item.done, total: item.total })}</p>
      </div>
      {detail ? <Conditions detail={detail} /> : <Loading rows={1} />}
    </li>
  );
}

function Finished({ item }: { item: MyEnrollment }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3">
      <div className="min-w-0">
        <Link to={`/hoc/${item.enrollmentId}`} className="font-bold break-words underline underline-offset-4">
          {item.classTitle}
        </Link>
        <p className="text-table text-muted">{formatDate(item.endsOn)}</p>
      </div>
      {item.certificateCode && (
        <Link to={`/chung-chi/${item.certificateCode}`} state={{ fresh: true }} className={buttonClass("primary")}>
          {t("my.cert")}
        </Link>
      )}
    </li>
  );
}

export function MyClassesPage() {
  const joined = (useLocation().state as { joined?: string } | null)?.joined;
  const first = useActive();
  const active = useList<MyEnrollment>(["enrollments"], "/me/enrollments", { fixed: { state: "active" } });
  const done = useList<MyEnrollment>(["enrollments"], "/me/enrollments", { fixed: { state: "finished" }, prefix: "x" });
  const shown = useDetails((active.rows ?? []).slice(0, 20).map((e) => e.enrollmentId));
  const candidates = useDetails((first.data?.items ?? []).slice(0, 8).map((e) => e.enrollmentId));
  const detailOf = (id: string) => shown.find((d) => d.data?.enrollmentId === id)?.data;
  const steps = candidates.flatMap((d) => (d.data ? [{ ...nextStep(d.data), title: d.data.classTitle }] : [])).sort((a, b) => a.urgent - b.urgent);
  const top = steps[0];
  const loading = first.isPending || candidates.some((d) => d.isPending);
  const error = active.error ?? done.error ?? first.error ?? shown.find((d) => d.error)?.error;
  const none = active.data?.total === 0 && done.data?.total === 0;
  const retry = () => {
    void first.refetch();
    active.refetch();
    done.refetch();
  };

  return (
    <>
      <div className="border-b-6 border-signal bg-brand text-paper">
        <div className="mx-auto grid max-w-[1328px] justify-items-start gap-3 px-4 py-8">
          {!none && <h1 className="text-table font-semibold">{t("my.back")}</h1>}
          {error && !first.data ? (
            <p className="title-page">{t("err.title")}</p>
          ) : loading ? (
            <p className="title-page">{t("common.loading")}</p>
          ) : top ? (
            <>
              <p className="font-semibold text-signal">
                {t("my.next")}
                {(first.data?.total ?? 0) > 1 ? `. ${top.title}` : ""}
              </p>
              <p className="title-display max-w-[24ch] break-words">{top.text}</p>
              {top.action && (
                <Link to={top.action.to} className={buttonClass("cta")}>
                  {top.action.label}
                </Link>
              )}
            </>
          ) : (
            <p className="title-page">{none ? t("my.back") : t("my.allDone")}</p>
          )}
        </div>
      </div>
      <PageBody>
        {joined && (
          <p role="status" className="border-l-8 border-ok bg-paper p-3 font-semibold break-words">
            {t("invite.joined", { title: joined })}
          </p>
        )}
        {error ? <ErrorState error={error} onRetry={retry} /> : null}
        <Recerts />
        {!active.rows && !active.error && <Loading rows={4} />}
        {none && <EmptyState title={t("my.empty")} hint={t("my.emptyHint")} />}
        {active.total > 0 && (
          <section aria-labelledby="active">
            <h2 id="active" className="border-b-2 border-ink pb-2 text-section">
              {t("my.active")}
            </h2>
            <ListFrame list={active}>
              <ul>
                {active.rows?.map((item) => (
                  <Active key={item.enrollmentId} item={item} detail={detailOf(item.enrollmentId)} />
                ))}
              </ul>
            </ListFrame>
            <Pager list={active} />
          </section>
        )}
        {done.total > 0 && (
          <section aria-labelledby="done">
            <h2 id="done" className="border-b-2 border-ink pb-2 text-section">
              {t("my.done")}
            </h2>
            <ListFrame list={done}>
              <ul>
                {done.rows?.map((item) => (
                  <Finished key={item.enrollmentId} item={item} />
                ))}
              </ul>
            </ListFrame>
            <Pager list={done} />
          </section>
        )}
      </PageBody>
    </>
  );
}
