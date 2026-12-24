import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { LearnerRow } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { Field } from "@/shared/ui/Field";
import { ReasonForm } from "@/shared/ui/ReasonForm";

/** Thêm giờ thi cho người cần hỗ trợ. Áp dụng cho lượt thi mở sau đó. */
export function Accommodation({ learner, onChanged }: { learner: LearnerRow; onChanged: () => void }) {
  const [percent, setPercent] = useState(String(learner.extraPercent ?? 25));
  const path = `/enrollments/${learner.enrollmentId}/accommodation`;
  const remove = useMutation({ mutationFn: () => api(path, { method: "DELETE" }), onSuccess: onChanged });
  const n = Number(percent);
  return (
    <div className="grid gap-2 border-t border-line pt-3">
      <p className="font-bold">{t("extra.title")}</p>
      {learner.extraPercent ? <p>{t("extra.now", { percent: learner.extraPercent })}</p> : null}
      <ReasonForm
        start={t(learner.extraPercent ? "extra.change" : "extra.start")}
        label={t("extra.reason")}
        hint={t("extra.hint")}
        submit={t("extra.submit", { name: learner.fullName })}
        extra={<Field label={t("extra.percent")} inputMode="numeric" value={percent} onChange={(e) => setPercent(e.target.value.replace(/\D/g, ""))} />}
        invalid={Number.isInteger(n) && n >= 1 && n <= 100 ? undefined : t("extra.range")}
        run={(reason) => api(path, { method: "PUT", body: { extraPercent: n, reason } })}
        onDone={onChanged}
      />
      {learner.extraPercent ? (
        <Button disabled={remove.isPending} onClick={() => remove.mutate()}>
          {t("extra.remove")}
        </Button>
      ) : null}
      <ErrorLine error={remove.error} />
    </div>
  );
}
