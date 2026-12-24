import { t } from "@/shared/i18n";
import type { CriterionKind, EvidenceStatus } from "@/shared/lib/types";
import { CriterionIcon, type Criterion as IconKind } from "./art/CriterionIcon";

/** Bốn kiểu ô của bảng bằng chứng. Chữ luôn đi cùng màu. */
export const EVIDENCE_LOOK: Record<EvidenceStatus, string> = {
  met: "bg-selected text-ink",
  missing: "bg-signal font-semibold text-ink",
  failed: "bg-bad font-semibold text-paper",
  exempt: "border-2 border-mid text-ink",
};

export function EvidenceTag({ status }: { status: EvidenceStatus }) {
  return <span className={`inline-block rounded-field px-2 py-1 text-table ${EVIDENCE_LOOK[status]}`}>{t(`ev.${status}`)}</span>;
}

const ICON: Record<CriterionKind, IconKind> = { lessons: "lessons", attendance: "attendance", practical: "practice", exam: "exam", assignment: "assignment", manual: "profile" };

/** Đồ vật của từng loại điều kiện, giống đầu cột bảng trong bản mẫu. */
export function KindIcon({ kind, className }: { kind: CriterionKind; className?: string }) {
  return <CriterionIcon kind={ICON[kind]} {...(className ? { className } : {})} />;
}
