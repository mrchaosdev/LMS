import { useQuery } from "@tanstack/react-query";
import { useLocation, useParams } from "react-router";
import { formatDate, formatTime, t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { RequestDetail } from "@/shared/lib/work";
import { ErrorState } from "@/shared/ui/ErrorState";
import { EvidenceTag } from "@/shared/ui/EvidenceTag";
import { FileLinks } from "@/shared/ui/FileLinks";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { RubricList } from "@/shared/ui/Rubric";
import { DecisionForm } from "./DecisionForm";

function Facts({ d }: { d: RequestDetail }) {
  const s = d.submission;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4">
      <section className="grid gap-2 bg-paper p-4">
        <h2 className="text-section font-bold">{t("decide.asked")}</h2>
        <p className="max-w-[70ch] break-words whitespace-pre-wrap">{d.reason}</p>
        {d.wantedName && <p className="font-semibold break-words">{t("req.wanted", { name: d.wantedName })}</p>}
        <p className="text-table text-muted">{t("decide.from", { email: d.email, time: formatTime(d.createdAt) })}</p>
        {d.kind === "extension" && d.expiresAt && <p>{t("decide.expires", { time: formatTime(d.expiresAt) })}</p>}
      </section>
      {s && (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3 bg-paper p-4">
          <h2 className="text-section font-bold">{t("decide.submission", { n: s.number })}</h2>
          <p>
            {t("decide.graded", { name: s.gradedBy ?? "" })} {s.points !== null && <b>{t("sub.points", { n: s.points, max: s.maxPoints })}</b>}
          </p>
          {s.body && <p className="max-w-[70ch] break-words whitespace-pre-wrap">{s.body}</p>}
          {s.files.length > 0 && <FileLinks files={s.files} />}
          <RubricList rubric={s.rubric} scores={s.scores} />
          {s.feedback && <p className="border-l-8 border-signal pl-3 break-words whitespace-pre-wrap">{s.feedback}</p>}
        </section>
      )}
      {d.evidence.length > 0 && (
        <section className="grid gap-2 bg-paper p-4">
          <h2 className="text-section font-bold">{t("decide.evidence")}</h2>
          <ul>
            {d.evidence.map((e, i) => (
              <li key={i} className="flex flex-wrap items-center gap-3 border-t border-line py-2">
                <EvidenceTag status={e.status} />
                <span className="min-w-0 break-words">
                  {e.recordedBy ?? t("history.system")}, {formatTime(e.recordedAt)}
                  {e.note && <span className="block text-muted">{e.note}</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Outcome({ d }: { d: RequestDetail }) {
  return (
    <div className="grid content-start gap-2 border-t-6 border-brand bg-paper p-4">
      <h2 className="text-section font-bold">{t(`req.state.${d.state}`)}</h2>
      {d.handledAt && <p>{t("decide.handledBy", { name: d.handledBy ?? "", date: formatDate(d.handledAt) })}</p>}
      {d.response && <p className="break-words whitespace-pre-wrap">{d.response}</p>}
      {d.change && (
        <p className="font-semibold">
          {t("decide.change", { from: d.change.oldPoints, to: d.change.newPoints })}
          {d.change.oldPassed !== d.change.newPassed ? ` ${t(d.change.newPassed ? "decide.nowPassed" : "decide.nowFailed")}` : ""}
        </p>
      )}
    </div>
  );
}

export function RequestPage() {
  const { requestId = "" } = useParams();
  const back = (useLocation().state as { back?: string } | null)?.back ?? "";
  const query = useQuery({ queryKey: ["request", requestId], queryFn: ({ signal }) => api<RequestDetail>(`/requests/${requestId}`, { signal }), refetchOnWindowFocus: false });
  const d = query.data;
  return (
    <>
      <PageBand
        back={{ to: `/xu-ly-yeu-cau${back}`, label: t("decide.back") }}
        lead={d ? `${t(`req.kind.${d.kind}`)}: ${d.subject}` : undefined}
        title={d?.fullName ?? t("nav.requestQueue")}
        meta={d && <p>{d.classTitle}. {d.state === "open" ? t(d.overdue ? "queue.overdue" : "queue.due", { date: formatDate(d.dueAt) }) : t(`req.state.${d.state}`)}</p>}
      />
      <PageBody>
        {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
        {!d ? (
          !query.error && <Loading rows={6} />
        ) : (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <Facts d={d} />
            {d.state !== "open" ? (
              <Outcome d={d} />
            ) : d.canDecide ? (
              <DecisionForm key={d.id} detail={d} />
            ) : (
              <p className="border-l-8 border-signal bg-paper p-4 font-semibold">{t("decide.notYou")}</p>
            )}
          </div>
        )}
      </PageBody>
    </>
  );
}
