import { Link } from "react-router";
import { formatTime, t } from "@/shared/i18n";
import type { Criterion, EvidenceStatus, MyEnrollmentDetail } from "@/shared/lib/types";
import { EvidenceHistory } from "@/shared/ui/EvidenceHistory";
import { RequestButton } from "@/shared/ui/RequestButton";

/** Phần mở ra của một điều kiện: ai ghi, và việc xin được ngay tại chỗ khi chưa đạt. */
export function ConditionPanel({ detail, criterion, status }: { detail: MyEnrollmentDetail; criterion: Criterion; status: EvidenceStatus }) {
  const open = status !== "met" && status !== "exempt" && !detail.released;
  const past = detail.sessions.filter((s) => new Date(s.endsAt).getTime() < Date.now()).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return (
    <div className="grid gap-3 border-l-8 border-brand bg-surface p-3">
      <EvidenceHistory enrollmentId={detail.enrollmentId} criterionId={criterion.id} />
      {criterion.kind === "assignment" && detail.assignments.length > 0 && (
        <Link to={`/hoc/${detail.enrollmentId}#assignments`} className="inline-flex min-h-11 items-center justify-self-start underline underline-offset-4">
          {t("enr.toAssignments")}
        </Link>
      )}
      {open && criterion.kind === "attendance" && past.length > 0 && (
        <div className="grid gap-1">
          <p className="font-semibold">{t("enr.makeupTitle")}</p>
          <ul>
            {past.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line py-2">
                <span>{formatTime(s.startsAt)}</span>
                <RequestButton enrollmentId={detail.enrollmentId} kind="makeup" targetId={s.id} label={t("ask.kind.makeup")} subject={formatTime(s.startsAt)} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {open && (
        <div className="justify-self-start">
          <RequestButton enrollmentId={detail.enrollmentId} kind="criterion" targetId={criterion.id} label={t("ask.kind.criterion")} subject={criterion.label} />
        </div>
      )}
    </div>
  );
}
