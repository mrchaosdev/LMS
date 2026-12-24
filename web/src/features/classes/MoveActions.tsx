import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { formatDate, t, todayInVietnam } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import type { ClassDetail, ClassSummary, LearnerRow, Page } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { ReasonDialog } from "@/shared/ui/ReasonDialog";
import { Select } from "@/shared/ui/Select";
import { classKey, learnersKey } from "./queries";

type Props = { detail: ClassDetail; learner: LearnerRow; onMoved: (message: string) => void };
type Inner = Props & { onClose: () => void };

/** Sau khi rút hoặc chuyển: bảng, số đếm và đơn của doanh nghiệp đều đổi. */
function useRefresh() {
  const client = useQueryClient();
  return (classId: string) => {
    void client.invalidateQueries({ queryKey: learnersKey(classId) });
    void client.invalidateQueries({ queryKey: classKey(classId) });
    void client.invalidateQueries({ queryKey: ["classes"] });
    void client.invalidateQueries({ queryKey: ["orders"] });
  };
}

function Withdraw({ detail, learner, onMoved, onClose }: Inner) {
  const refresh = useRefresh();
  return (
    <ReasonDialog
      title={t("cls.out.title", { name: learner.fullName })}
      submit={t("cls.out.submit")}
      onClose={onClose}
      run={(reason) => api(`/enrollments/${learner.enrollmentId}/withdrawal`, { method: "POST", body: { reason } })}
      onDone={() => {
        refresh(detail.id);
        onMoved(t("cls.out.done", { name: learner.fullName }));
      }}
    >
      <p>{t("cls.out.effect")}</p>
      {learner.organizationName && <p className="font-semibold break-words">{t("cls.out.seat", { org: learner.organizationName })}</p>}
    </ReasonDialog>
  );
}

function Transfer({ detail, learner, onMoved, onClose }: Inner) {
  const refresh = useRefresh();
  const [target, setTarget] = useState("");
  // Máy chủ chỉ nhận lớp cùng phiên bản khóa. Điều kiện gắn với phiên bản, nên cùng bộ mã điều kiện là cùng phiên bản.
  const version = (c: ClassDetail) => c.criteria.map((x) => x.id).sort().join();
  const classes = useQuery({
    queryKey: ["classes", "transfer", detail.id],
    queryFn: async ({ signal }) => {
      // API chưa lọc theo khóa, nên đi hết các trang rồi lọc ở đây.
      const all: ClassSummary[] = [];
      for (let page = 1; page <= 10; page++) {
        const found = await api<Page<ClassSummary>>(`/classes?page=${page}&pageSize=100`, { signal });
        all.push(...found.items);
        if (all.length >= found.total) break;
      }
      const today = todayInVietnam();
      const likely = all.filter((c) => c.id !== detail.id && c.courseTitle === detail.courseTitle && !c.cancelled && c.endsOn >= today);
      const full = await Promise.all(likely.map((c) => api<ClassDetail>(`/classes/${c.id}`, { signal })));
      return full.filter((c) => version(c) === version(detail));
    },
  });
  const open = classes.data ?? [];
  const chosen = open.find((c) => c.id === target);
  const met = new Set(learner.evidence.filter((e) => e.status === "met" || e.status === "exempt").map((e) => e.criterionId));
  const carried = detail.criteria.filter((c) => met.has(c.id) && (c.kind === "lessons" || c.kind === "practical" || c.kind === "exam")).map((c) => c.label);
  return (
    <ReasonDialog
      title={t("cls.move.title", { name: learner.fullName })}
      submit={chosen ? t("cls.move.submit", { code: chosen.code }) : t("cls.move.start")}
      invalid={!chosen}
      onClose={onClose}
      run={(reason) => api(`/enrollments/${learner.enrollmentId}/transfer`, { method: "POST", body: { classId: target, reason } })}
      explain={(e) => {
        if (!(e instanceof ApiError) || e.status !== 409) return errorText(e);
        return e.code === "class_full" ? t("cls.move.full") : t("cls.move.refused");
      }}
      onDone={() => {
        refresh(detail.id);
        refresh(target);
        onMoved(t("cls.move.done", { name: learner.fullName, code: chosen?.code ?? "" }));
      }}
    >
      {classes.error ? (
        <ErrorState error={classes.error} onRetry={() => void classes.refetch()} />
      ) : !classes.data ? (
        <Loading rows={2} />
      ) : open.length === 0 ? (
        <p className="border-l-8 border-signal pl-3 font-semibold">{t("cls.move.none")}</p>
      ) : (
        <Select
          label={t("cls.move.target")}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          options={[["", t("cls.move.pick")], ...open.map((c): [string, string] => [c.id, `${c.code}, ${formatDate(c.startsOn)}, ${t("cls.size", { enrolled: c.counts.enrolled, capacity: c.capacity })}`])]}
        />
      )}
      <div className="grid gap-1 text-table">
        <p className="break-words">
          <b>{t("cls.move.carried")}</b> {carried.length ? carried.join(", ") : t("cls.move.nothing")}
        </p>
        <p>{t("cls.move.rule")}</p>
      </div>
    </ReasonDialog>
  );
}

export function MoveActions(props: Props) {
  const [open, setOpen] = useState<"out" | "move" | null>(null);
  const close = () => setOpen(null);
  return (
    <div className="flex flex-wrap gap-2 border-t border-line pt-3">
      <Button onClick={() => setOpen("move")}>{t("cls.move.start")}</Button>
      <Button onClick={() => setOpen("out")}>{t("cls.out.start")}</Button>
      {open === "out" && <Withdraw {...props} onClose={close} />}
      {open === "move" && <Transfer {...props} onClose={close} />}
    </div>
  );
}
