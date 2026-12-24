import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type Ref } from "react";
import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import type { ClassDetail, Criterion, EvidenceEntry, LearnerRow } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { EvidenceHistory, historyKey } from "@/shared/ui/EvidenceHistory";
import { EvidenceTag, KindIcon } from "@/shared/ui/EvidenceTag";
import { TextArea } from "@/shared/ui/TextArea";
import { CertificateActions } from "@/shared/ui/CertificateActions";
import { Accommodation } from "./Accommodation";
import { ExtendForm } from "./ExtendForm";
import { MoveActions } from "./MoveActions";
import { classKey, learnersKey } from "./queries";
import { ReasonForm } from "@/shared/ui/ReasonForm";

type Props = {
  ref: Ref<HTMLDivElement>;
  detail: ClassDetail;
  learner: LearnerRow;
  criterion: Criterion;
  onClose: () => void;
  onChanged: () => void;
  /** Học viên rời bảng này (rút hoặc chuyển lớp). */
  onMoved: (message: string) => void;
};

/** Bảng kẹp: kết luận của một ô, ai ghi, lúc nào, và việc làm tiếp ngay tại chỗ. */
export function EvidencePanel({ ref, detail, learner, criterion, onClose, onChanged, onMoved }: Props) {
  const client = useQueryClient();
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const status = learner.evidence.find((e) => e.criterionId === criterion.id)?.status ?? "missing";
  const released = learner.state === "released";
  const withdrawn = learner.state === "withdrawn";
  const locked = released || withdrawn || detail.cancelled;
  const coordinator = detail.myRoles.includes("coordinator");
  const instructor = detail.myRoles.includes("instructor");
  const refresh = () => {
    setSaved(true);
    onChanged();
    void client.invalidateQueries({ queryKey: learnersKey(detail.id) });
    void client.invalidateQueries({ queryKey: classKey(detail.id) });
    void client.invalidateQueries({ queryKey: historyKey(learner.enrollmentId, criterion.id) });
  };
  const record = useMutation({
    mutationFn: (result: "met" | "failed") =>
      api<EvidenceEntry>(`/enrollments/${learner.enrollmentId}/evidence`, {
        method: "POST",
        body: { criterionId: criterion.id, status: result, ...(note.trim() ? { note: note.trim() } : {}) },
      }),
    onSuccess: () => {
      setNote("");
      refresh();
    },
  });
  const recordable = instructor && !locked && (criterion.kind === "practical" || criterion.kind === "manual");

  return (
    <div ref={ref} tabIndex={-1} onKeyDown={(e) => e.key === "Escape" && onClose()} className="relative rounded-dialog bg-brand px-3 pt-8 pb-3">
      <span className="absolute -top-2 left-1/2 h-8 w-28 -translate-x-1/2 rounded-field bg-safety" aria-hidden="true" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-field bg-paper p-4 text-body">
        <p className="break-words">
          <b>{learner.fullName}</b>
          <span className="block text-table text-muted">{learner.email}</span>
        </p>
        <h2 className="flex items-center gap-2 text-section break-words">
          <KindIcon kind={criterion.kind} />
          {criterion.label}
        </h2>
        <p>
          <EvidenceTag status={status} />
          {!criterion.required && <span className="ml-2 text-table text-muted">{t("crit.optional")}</span>}
        </p>
        <p role="status" className={saved ? "font-semibold text-ok" : "sr-only"}>
          {saved ? t("cls.panel.saved") : ""}
        </p>
        <EvidenceHistory enrollmentId={learner.enrollmentId} criterionId={criterion.id} />
        {locked && (
          <p className="border-l-4 border-mid pl-3">{t(detail.cancelled ? "cls.panel.cancelled" : withdrawn ? "cls.panel.withdrawn" : "cls.panel.locked")}</p>
        )}
        {recordable && (
          <div className="grid gap-2 border-t border-line pt-3">
            <TextArea label={t("cls.record.note")} rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
            {record.error && (
              <p role="alert" className="font-semibold text-bad">
                {errorText(record.error)}
              </p>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button look="primary" disabled={record.isPending} onClick={() => record.mutate("met")}>
                {t("cls.record.met")}
              </Button>
              <Button disabled={record.isPending} onClick={() => record.mutate("failed")}>
                {t("cls.record.failed")}
              </Button>
            </div>
          </div>
        )}
        {instructor && !locked && criterion.kind === "attendance" && (
          <Link to={`/lop/${detail.id}?tab=diem-danh`} className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">
            {t("cls.record.attendance")}
          </Link>
        )}
        {coordinator && !locked && status !== "met" && status !== "exempt" && (
          <ReasonForm
            start={t("cls.exempt.start")}
            label={t("cls.exempt.reason")}
            hint={t("cls.exempt.hint")}
            submit={t("cls.exempt.submit", { criterion: criterion.label, name: learner.fullName })}
            run={(reason) =>
              api<EvidenceEntry>(`/enrollments/${learner.enrollmentId}/exemptions`, { method: "POST", body: { criterionId: criterion.id, reason } })
            }
            onDone={refresh}
          />
        )}
        {(learner.missingRequirements?.length ?? 0) > 0 && <p className="font-semibold break-words text-wait">{t("cls.blockedMissing", { list: learner.missingRequirements!.join(", ") })}</p>}
        {coordinator && !locked && <Accommodation key={learner.enrollmentId} learner={learner} onChanged={refresh} />}
        {coordinator && detail.kind === "self_paced" && !locked && <ExtendForm detail={detail} learner={learner} />}
        {coordinator && !locked && <MoveActions detail={detail} learner={learner} onMoved={onMoved} />}
        {learner.certificateCode && <CertificateActions code={learner.certificateCode} name={learner.fullName} canWithdraw={coordinator} />}
        <Button onClick={onClose}>{t("common.close")}</Button>
      </div>
    </div>
  );
}
