import { Link } from "react-router";
import { t } from "@/shared/i18n";
import type { MyEnrollmentDetail, Result } from "@/shared/lib/types";
import { buttonClass } from "@/shared/ui/Button";
import { RequestButton } from "@/shared/ui/RequestButton";
import { examDone, isExpired } from "./next";

function lastText(last: Result) {
  if (last.status === "submitted") return t("enr.lastWaiting");
  // Điểm do người chấm chỉ hiện sau khi công bố.
  if (last.score == null) return t("enr.lastHidden");
  return t(last.passed ? "enr.lastPass" : "enr.lastFail", { score: last.score ?? 0, max: last.maxScore ?? 0 });
}

export function Exams({ detail }: { detail: MyEnrollmentDetail }) {
  const closed = isExpired(detail.expiresAt);
  return (
    <section aria-labelledby="exams">
      <h2 id="exams" className="pb-1 text-section">
        {t("enr.exams")}
      </h2>
      {detail.exams.length === 0 && <p className="text-muted">{t("enr.noExams")}</p>}
      <ul>
        {detail.exams.map((exam) => (
          <li key={exam.id} className="grid justify-items-start gap-1 border-t border-line py-3">
            <p className="font-semibold break-words">{exam.title}</p>
            <p className="text-table text-muted">
              {t("enr.examFacts", { minutes: exam.durationMinutes, percent: exam.passPercent, left: exam.attemptsLeft })}
            </p>
            {exam.last && <p className={`font-semibold ${exam.last.passed ? "text-ok" : "text-wait"}`}>{lastText(exam.last)}</p>}
            {exam.last?.canAppeal && <RequestButton enrollmentId={detail.enrollmentId} kind="exam" targetId={exam.last.attemptId} label={t("ask.kind.exam")} subject={exam.title} />}
            {!closed && exam.openAttemptId && (
              <Link to={`/thi/${exam.openAttemptId}?ghidanh=${detail.enrollmentId}`} className={buttonClass("primary")}>
                {t("next.resume.go")}
              </Link>
            )}
            {!closed && !exam.openAttemptId && !examDone(detail, exam) && exam.attemptsLeft > 0 && (
              <Link to={`/hoc/${detail.enrollmentId}/thi/${exam.id}`} className={buttonClass()}>
                {t("next.exam.go")}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
