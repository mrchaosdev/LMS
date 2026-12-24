import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { formatTime, t, todayInVietnam } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { AttendanceRow, ClassDetail, ClassSession } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { INPUT } from "@/shared/ui/Field";
import { Loading } from "@/shared/ui/Loading";
import { SaveState } from "@/shared/ui/SaveState";
import { useAttendanceQueue } from "./useAttendanceQueue";

function Roll({ detail, session }: { detail: ClassDetail; session: ClassSession }) {
  const canWrite = detail.myRoles.includes("instructor") && !detail.cancelled;
  const rows = useQuery({
    queryKey: ["attendance", detail.id, session.id],
    queryFn: ({ signal }) => api<AttendanceRow[]>(`/classes/${detail.id}/sessions/${session.id}/attendance`, { signal }),
  });
  const { pending, canUndo, status, error, mark, undoLast, discard, retry } = useAttendanceQueue(detail.id, session.id);
  if (!rows.data) return rows.error ? <ErrorState error={rows.error} onRetry={() => void rows.refetch()} /> : <Loading rows={6} />;
  if (rows.data.length === 0) return <EmptyState title={t("cls.att.empty")} />;

  const value = (row: AttendanceRow) => pending[row.enrollmentId] ?? row.present;
  const blank = rows.data.filter((r) => value(r) === null);
  const present = rows.data.filter((r) => value(r) === true).length;
  const waiting = Object.keys(pending).length;

  return (
    <div className="grid gap-3">
      {!canWrite && !detail.cancelled && <p className="border-l-4 border-mid pl-3">{t("cls.att.readonly")}</p>}
      <p className="text-section font-bold" aria-live="polite">
        {t("cls.att.counts", { present, absent: rows.data.length - present - blank.length, blank: blank.length })}
      </p>
      {canWrite && blank.length > 0 && (
        <Button look="primary" className="justify-self-start" onClick={() => mark(Object.fromEntries(blank.map((r) => [r.enrollmentId, true])))}>
          {t("cls.att.rest", { n: blank.length })}
        </Button>
      )}
      {error && (
        <div role="alert" className="grid justify-items-start gap-2 border-l-8 border-bad bg-paper p-4">
          <p className="font-semibold">{error}</p>
          <Button onClick={discard}>{t("cls.att.discard")}</Button>
        </div>
      )}
      <ul className="bg-paper">
        {rows.data.map((row) => (
          <li key={row.enrollmentId} className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
            <span className="min-w-0 flex-1 basis-40 font-semibold break-words">
              {row.fullName}
              {row.enrollmentId in pending && <span className="ml-2 inline-block size-2 rounded-full bg-safety" aria-hidden="true" />}
            </span>
            <span role="group" aria-label={row.fullName} className="grid max-w-full grid-cols-2 gap-1">
              {([true, false] as const).map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  disabled={!canWrite}
                  aria-pressed={value(row) === v}
                  onClick={() => value(row) !== v && mark({ [row.enrollmentId]: v })}
                  className={`min-h-11 min-w-[88px] rounded-field border border-control px-2 font-semibold disabled:cursor-default ${
                    value(row) !== v ? "bg-paper" : v ? "border-brand bg-brand text-paper" : "border-ink bg-signal"
                  }`}
                >
                  {t(v ? "cls.att.present" : "cls.att.absent")}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
      {canWrite && (
        <div className={`sticky bottom-0 flex min-h-16 flex-wrap items-center justify-between gap-3 border-t-4 border-ink bg-paper px-3 py-2 ${status.state === "idle" && !waiting ? "invisible" : ""}`}>
          <div role="status">
            {waiting > 0 && status.state !== "saving" && status.state !== "offline" ? (
              <p className="font-semibold">{t("cls.att.pending", { n: waiting })}</p>
            ) : (
              <SaveState status={status} />
            )}
          </div>
          {canUndo && <Button onClick={undoLast}>{t("cls.att.undo")}</Button>}
          {status.state === "offline" && <Button onClick={retry}>{t("cls.att.retry")}</Button>}
        </div>
      )}
    </div>
  );
}

export function AttendanceTab({ detail, today }: { detail: ClassDetail; today: string }) {
  const [params, setParams] = useSearchParams();
  const sessions = [...detail.sessions].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const day = (s: ClassSession) => todayInVietnam(new Date(s.startsAt));
  // Mặc định: buổi hôm nay, không có thì buổi gần nhất đã qua.
  const fallback = sessions.find((s) => day(s) === today) ?? [...sessions].reverse().find((s) => day(s) < today) ?? sessions[0];
  const session = sessions.find((s) => s.id === params.get("buoi")) ?? fallback;
  if (!session) return <EmptyState title={t("cls.att.none")} hint={t("cls.att.noneHint")} />;
  return (
    <div className="grid w-full max-w-2xl grid-cols-[minmax(0,1fr)] gap-3">
      <label className="grid gap-1 font-semibold">
        {t("cls.att.session")}
        <select
          className={INPUT}
          value={session.id}
          onChange={(e) => setParams({ tab: "diem-danh", buoi: e.target.value }, { replace: true, preventScrollReset: true })}
        >
          {sessions.map((s, i) => (
            <option key={s.id} value={s.id}>
              {t("cls.att.option", { n: i + 1, time: formatTime(s.startsAt) })}
            </option>
          ))}
        </select>
      </label>
      {day(session) > today && <p className="font-semibold text-wait">{t("cls.att.future")}</p>}
      <Roll key={session.id} detail={detail} session={session} />
    </div>
  );
}
