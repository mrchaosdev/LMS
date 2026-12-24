import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatTime, t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import type { Page } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { ErrorState } from "@/shared/ui/ErrorState";
import { commentsKey, type ReviewComment } from "./types";

export function useComments(versionId: string) {
  return useQuery({ queryKey: commentsKey(versionId), queryFn: ({ signal }) => api<Page<ReviewComment>>(`/course-versions/${versionId}/comments?pageSize=100`, { signal }) });
}

type Props = { versionId: string; lessonId?: string; onOpen?: (lessonId: string) => void; banner?: boolean; onAll?: () => void };

/** Góp ý của người duyệt. `banner` là dải đầu bàn soạn: lời nhắn chung chưa xử lý, còn lại xem ở thẻ kiểm. `lessonId` bỏ trống là mọi góp ý của bản. */
export function Comments({ versionId, lessonId, onOpen, banner = false, onAll }: Props) {
  const client = useQueryClient();
  const query = useComments(versionId);
  const resolve = useMutation({
    mutationFn: ({ id, resolved }: { id: string; resolved: boolean }) => api(`/review-comments/${id}/resolution`, { method: "PUT", body: { resolved } }),
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: commentsKey(versionId) }), client.invalidateQueries({ queryKey: ["version", versionId] })]),
  });
  if (!query.data) return query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null;
  const items = query.data.items.filter((c) => (!lessonId || c.lessonId === lessonId) && !(banner && c.resolvedAt));
  if (items.length === 0) return null;
  // Góp ý của từng bài đã hiện cạnh bài, ở đầu bàn soạn chỉ cần lời nhắn chung.
  const shown = banner ? items.filter((c) => c.lessonId === null) : items;
  // Chưa xử lý đứng trên.
  const sorted = [...shown].sort((a, b) => Number(a.resolvedAt !== null) - Number(b.resolvedAt !== null));
  return (
    <section aria-label={t("comments.title")} className={`grid grid-cols-[minmax(0,1fr)] gap-2 ${banner ? "border-t-6 border-signal bg-paper p-3" : ""}`}>
      {banner ? (
        <div>
          <h2 className="text-section font-bold">{t("comments.bannerTitle", { n: items.length })}</h2>
          <p>{t("comments.bannerHint")}</p>
        </div>
      ) : (
        <h3 className="font-bold">{t("comments.count", { n: items.filter((c) => !c.resolvedAt).length })}</h3>
      )}
      {resolve.error && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(resolve.error)}
        </p>
      )}
      <ul className="grid gap-2">
        {sorted.map((c) => (
          <li key={c.id} className={`grid gap-1 border-l-8 bg-paper p-3 ${c.resolvedAt ? "border-line text-muted" : "border-signal"}`}>
            <p className="text-table font-semibold break-words">
              {c.author}, {formatTime(c.createdAt)}
            </p>
            {!lessonId && c.lessonId && onOpen && (
              <button type="button" className="min-h-11 text-left font-semibold break-words underline underline-offset-4" onClick={() => onOpen(c.lessonId!)}>
                {c.lessonTitle}
              </button>
            )}
            <p className="break-words whitespace-pre-line">{c.body}</p>
            {c.resolvedAt && <p className="text-table">{t("comments.resolvedBy", { name: c.resolvedBy ?? "" })}</p>}
            <Button className="justify-self-start" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: c.id, resolved: !c.resolvedAt })}>
              {t(c.resolvedAt ? "comments.reopen" : "comments.resolve")}
            </Button>
          </li>
        ))}
      </ul>
      {banner && shown.length < items.length && (
        <Button className="justify-self-start" onClick={onAll}>
          {t("comments.all", { n: items.length })}
        </Button>
      )}
    </section>
  );
}
