import { useMutation, useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { useNavigate, useParams } from "react-router";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import type { Attempt, MyEnrollmentDetail } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody } from "@/shared/ui/PageBand";

const useOnline = () =>
  useSyncExternalStore(
    (notify) => {
      window.addEventListener("online", notify);
      window.addEventListener("offline", notify);
      return () => {
        window.removeEventListener("online", notify);
        window.removeEventListener("offline", notify);
      };
    },
    () => navigator.onLine,
  );

export function IntroPage() {
  const { enrollmentId = "", examId = "" } = useParams();
  const navigate = useNavigate();
  const online = useOnline();
  const query = useQuery({
    queryKey: ["enrollment", enrollmentId],
    queryFn: ({ signal }) => api<MyEnrollmentDetail>(`/me/enrollments/${enrollmentId}`, { signal }),
  });
  const start = useMutation({
    mutationFn: () => api<Attempt>(`/exams/${examId}/attempts`, { method: "POST", body: { enrollmentId } }),
    onSuccess: (attempt) => void navigate(`/thi/${attempt.id}?ghidanh=${enrollmentId}`),
  });
  const d = query.data;
  if (!d)
    return <PageBody>{query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={6} />}</PageBody>;
  const exam = d.exams.find((e) => e.id === examId);
  const missing = d.criteria.filter(
    (c) => c.required && c.kind !== "exam" && !d.evidence.some((e) => e.criterionId === c.id && (e.status === "met" || e.status === "exempt")),
  );
  const open = exam?.openAttemptId;

  return (
    <>
      <PageBand back={{ to: `/hoc/${enrollmentId}`, label: t("result.back") }} lead={t("exam.before")} title={exam?.title ?? t("exam.gone")} />
      {exam && (
        <PageBody>
          <div className="grid max-w-3xl gap-6">
            <dl className="grid gap-x-8 gap-y-2 border-y-2 border-ink py-3 sm:grid-cols-3">
              {[
                [t("exam.duration"), t("exam.minutes", { n: exam.durationMinutes })],
                [t("exam.pass"), t("exam.passValue", { n: exam.passPercent })],
                [t("exam.attempts"), String(exam.attemptsLeft)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 sm:block">
                  <dt className="text-muted">{k}</dt>
                  <dd className="text-section font-bold">{v}</dd>
                </div>
              ))}
            </dl>
            <ul className="grid max-w-[70ch] list-disc gap-2 pl-5 text-lesson">
              <li>{t("exam.rule.clock")}</li>
              <li>{t("exam.rule.save")}</li>
              <li>{t("exam.rule.end")}</li>
              <li>{t("exam.rule.once")}</li>
            </ul>
            {missing.length > 0 && <p className="border-l-8 border-signal pl-3">{t("exam.missing", { list: missing.map((c) => c.label).join(", ") })}</p>}
            <p role="status" className={`font-semibold ${online ? "text-ok" : "text-bad"}`}>
              {t(online ? "exam.online" : "exam.offline")}
            </p>
            {start.error && (
              <p role="alert" className="font-semibold text-bad">
                {errorText(start.error)}
              </p>
            )}
            {!open && exam.attemptsLeft === 0 ? (
              <p className="font-semibold text-wait">{t("exam.none")}</p>
            ) : (
              <Button look="cta" className="justify-self-start" disabled={!online || start.isPending} onClick={() => start.mutate()}>
                {open ? t("exam.resume") : t("exam.start", { n: exam.durationMinutes })}
              </Button>
            )}
          </div>
        </PageBody>
      )}
    </>
  );
}
