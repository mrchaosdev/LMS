import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import type { ClassDetail, ReleasePreview } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { classKey, learnersKey } from "./queries";

type Props = { detail: ClassDetail; open: boolean; onClose: () => void; onDone: (message: string) => void };

function Content({ detail, onClose, onDone }: Omit<Props, "open">) {
  const client = useQueryClient();
  const preview = useQuery({
    queryKey: ["release", detail.id],
    queryFn: ({ signal }) => api<ReleasePreview>(`/classes/${detail.id}/release`, { signal }),
    gcTime: 0,
  });
  const release = useMutation({
    mutationFn: (enrollmentIds: string[]) =>
      api<{ released: number; held: number }>(`/classes/${detail.id}/release`, { method: "POST", body: { enrollmentIds } }),
    onSuccess: (result) => {
      void client.invalidateQueries({ queryKey: classKey(detail.id) });
      void client.invalidateQueries({ queryKey: learnersKey(detail.id) });
      void client.invalidateQueries({ queryKey: ["classes"] });
      onDone(t("cls.release.done", result));
    },
    onError: () => void preview.refetch(),
  });
  const data = preview.data;
  if (!data) return preview.error ? <ErrorState error={preview.error} onRetry={() => void preview.refetch()} /> : <Loading rows={4} />;
  const label = (id: string) => detail.criteria.find((c) => c.id === id)?.label ?? "";
  const changed = release.error instanceof ApiError && release.error.status === 409;
  const n = data.ready.length;

  return (
    <div className="grid gap-4">
      {release.error && (
        <p role="alert" className="border-l-8 border-bad pl-3 font-semibold">
          {changed ? t("cls.release.changed") : errorText(release.error)}
        </p>
      )}
      <p>{n > 0 ? t("cls.release.intro", { n }) : t("cls.release.none")}</p>
      {n > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">{t("cls.release.ready", { n })}</summary>
          <ul className="columns-2 gap-4 text-table">
            {data.ready.map((p) => (
              <li key={p.enrollmentId} className="break-words">
                {p.fullName}
              </li>
            ))}
          </ul>
        </details>
      )}
      {data.held.length > 0 && (
        <div>
          <h3 className="pb-1">{t("cls.release.held", { n: data.held.length })}</h3>
          <ul className="max-h-64 overflow-y-auto">
            {data.held.map((p) => (
              <li key={p.enrollmentId} className="grid gap-x-3 border-t border-line py-2 sm:grid-cols-[1fr_1.3fr]">
                <b className="break-words">{p.fullName}</b>
                <ul className="text-table">
                  {p.reasons.length === 0 && <li>{t("cls.release.own")}</li>}
                  {p.reasons.map((r) => (
                    <li key={`${r.criterionId}-${r.kind}`}>{t(`cls.release.${r.kind}`, { criterion: label(r.criterionId) })}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        <Button onClick={onClose}>{t("cls.release.later")}</Button>
        {n > 0 && (
          <Button look="cta" disabled={release.isPending || preview.isFetching} onClick={() => release.mutate(data.ready.map((p) => p.enrollmentId))}>
            {release.isPending ? t("cls.release.busy") : t("cls.publish", { n })}
          </Button>
        )}
      </div>
    </div>
  );
}

export function ReleaseDialog({ open, ...rest }: Props) {
  return (
    <Dialog open={open} onClose={rest.onClose} title={t("cls.publish", { n: rest.detail.counts.ready })}>
      <Content {...rest} />
    </Dialog>
  );
}
