import { useQuery } from "@tanstack/react-query";
import { formatTime, t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { EvidenceEntry } from "@/shared/lib/types";
import { ErrorState } from "./ErrorState";
import { Loading } from "./Loading";

export const historyKey = (enrollmentId: string, criterionId: string) => ["evidence", enrollmentId, criterionId] as const;

function detailText({ detail }: EvidenceEntry) {
  const n = (key: string) => (typeof detail[key] === "number" ? (detail[key] as number) : undefined);
  const [present, total, score, maxScore, done] = [n("present"), n("total"), n("score"), n("maxScore"), n("done")];
  if (present !== undefined && total !== undefined) return t("history.present", { present, total });
  if (score !== undefined && maxScore !== undefined) return t("history.score", { score, maxScore });
  if (done !== undefined && total !== undefined) return t("history.done", { done, total });
  return "";
}

function Entry({ entry }: { entry: EvidenceEntry }) {
  return (
    <div className="grid gap-2">
      {detailText(entry) && <p className="font-semibold">{detailText(entry)}</p>}
      <dl className="grid gap-2">
        <div>
          <dt className="text-table text-muted">{t("history.by")}</dt>
          <dd className="break-words">{entry.recordedBy ?? t("history.system")}</dd>
        </div>
        <div>
          <dt className="text-table text-muted">{t("history.at")}</dt>
          <dd>{formatTime(entry.recordedAt)}</dd>
        </div>
        {entry.note && (
          <div>
            <dt className="text-table text-muted">{t("history.note")}</dt>
            <dd className="break-words whitespace-pre-wrap">{entry.note}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/** Lịch sử bằng chứng của một điều kiện, mới nhất trước. */
export function EvidenceHistory({ enrollmentId, criterionId }: { enrollmentId: string; criterionId: string }) {
  const history = useQuery({
    queryKey: historyKey(enrollmentId, criterionId),
    queryFn: ({ signal }) => api<EvidenceEntry[]>(`/enrollments/${enrollmentId}/evidence/${criterionId}`, { signal }),
  });
  if (!history.data) return history.error ? <ErrorState error={history.error} onRetry={() => void history.refetch()} /> : <Loading rows={2} />;
  const [latest, ...older] = history.data;
  if (!latest) return <p className="text-muted">{t("history.none")}</p>;
  return (
    <div className="grid gap-3">
      <Entry entry={latest} />
      {older.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">{t("history.older", { n: older.length })}</summary>
          <ol className="grid gap-3">
            {older.map((entry, i) => (
              <li key={`${entry.recordedAt}-${i}`} className="border-t border-line pt-3">
                <p className="font-bold">{t(`ev.${entry.status}`)}</p>
                <Entry entry={entry} />
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
