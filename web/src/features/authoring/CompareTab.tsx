import { useQuery } from "@tanstack/react-query";
import { t, type Key } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { StatusTag } from "@/shared/ui/StatusTag";
import { flushAll } from "./store";
import type { Change, VersionChanges, Version } from "./types";

const TONE = { added: "ok", removed: "bad", changed: "wait", moved: "neutral" } as const;

function Group({ title, items, onOpen }: { title: string; items: Change[]; onOpen: ((id: string) => void) | undefined }) {
  return (
    <section aria-label={title} className="grid gap-1">
      <h3 className="font-bold">
        {title} ({items.length})
      </h3>
      {items.length === 0 ? (
        <p className="text-muted">{t("diff.same")}</p>
      ) : (
        <ul className="border-t-2 border-ink">
          {items.map((c, i) => (
            <li key={`${c.id ?? c.title}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line bg-paper px-3 py-2">
              <StatusTag tone={TONE[c.change]}>{t(`diff.${c.change}`)}</StatusTag>
              <span className="min-w-0 flex-1 basis-48 break-words">
                {onOpen && c.id ? (
                  <button type="button" className="min-h-11 text-left font-semibold underline underline-offset-4" onClick={() => onOpen(c.id!)}>
                    {c.title}
                  </button>
                ) : (
                  <b>{c.title}</b>
                )}
                {c.before && <span className="block text-table text-muted">{t("diff.before", { name: c.before })}</span>}
                {c.fields.length > 0 && <span className="block text-table text-muted">{t("diff.fields", { list: c.fields.map((f) => t(`diff.field.${f}` as Key)).join(", ") })}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CompareTab({ version, onLesson }: { version: Version; onLesson: (id: string) => void }) {
  const query = useQuery({
    queryKey: ["changes", version.id],
    queryFn: async ({ signal }) => {
      await flushAll();
      return api<VersionChanges>(`/course-versions/${version.id}/changes`, { signal });
    },
    gcTime: 0,
  });
  const d = query.data;
  if (!d) return query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading />;
  return (
    <div className="mx-auto grid w-full max-w-[80ch] grid-cols-[minmax(0,1fr)] gap-5">
      <h2 className="text-section font-bold">{d.basedOn === null ? t("diff.first") : t("diff.title", { n: d.basedOn })}</h2>
      {d.basedOn !== null && (
        <>
          <Group title={t("diff.lessons")} items={d.lessons} onOpen={onLesson} />
          <Group title={t("editor.tab.exams")} items={d.exams} onOpen={undefined} />
          <Group title={t("editor.tab.assignments")} items={d.assignments} onOpen={undefined} />
          <Group title={t("editor.tab.criteria")} items={d.criteria} onOpen={undefined} />
        </>
      )}
    </div>
  );
}
