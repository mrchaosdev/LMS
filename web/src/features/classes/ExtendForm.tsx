import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { formatDate, t, todayInVietnam } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { ClassDetail, LearnerRow } from "@/shared/lib/types";
import { Field } from "@/shared/ui/Field";
import { learnersKey } from "./queries";
import { ReasonForm } from "@/shared/ui/ReasonForm";

export function ExtendForm({ detail, learner }: { detail: ClassDetail; learner: LearnerRow }) {
  const client = useQueryClient();
  const [date, setDate] = useState("");
  const [done, setDone] = useState("");
  const at = date ? new Date(`${date}T23:59:00+07:00`) : undefined;
  const bad = at && (at.getTime() <= Date.now() || (learner.expiresAt !== null && at <= new Date(learner.expiresAt)));
  return (
    <>
      {done && (
        <p role="status" className="font-semibold text-ok">
          {done}
        </p>
      )}
      <ReasonForm
        start={t("cls.extend.start")}
        label={t("cls.extend.reason")}
        hint={t("cls.extend.hint")}
        submit={t("cls.extend.submit", { name: learner.fullName })}
        invalid={bad ? t("cls.extend.bad") : undefined}
        extra={<Field label={t("cls.extend.date")} type="date" required min={todayInVietnam()} value={date} onChange={(e) => setDate(e.target.value)} />}
        run={(reason) =>
          api<{ expiresAt: string }>(`/enrollments/${learner.enrollmentId}/extension`, { method: "POST", body: { expiresAt: at?.toISOString(), reason } })
        }
        onDone={() => {
          if (at) setDone(t("cls.extend.done", { date: formatDate(at.toISOString()) }));
          void client.invalidateQueries({ queryKey: learnersKey(detail.id) });
        }}
      />
    </>
  );
}
