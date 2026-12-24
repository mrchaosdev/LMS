import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useParams } from "react-router";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { StatusTag } from "@/shared/ui/StatusTag";
import { KINDS, QuestionForm } from "./QuestionForm";
import { QuestionImport } from "./QuestionImport";
import { workspaceKey, type BankQuestion, type Workspace } from "./types";

const FILTERS = ["q", "kind", "topic", "difficulty", "state"];

export function QuestionBankPage() {
  const { courseId = "" } = useParams();
  const client = useQueryClient();
  const list = useList<BankQuestion>(["questions", courseId], `/courses/${courseId}/questions`, { filters: FILTERS });
  const topics = (list.data as { topics?: string[] } | undefined)?.topics ?? [];
  const course = useQuery({ queryKey: workspaceKey(courseId), queryFn: ({ signal }) => api<Workspace>(`/courses/${courseId}`, { signal }) });
  const [editing, setEditing] = useState<BankQuestion | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const retire = useMutation({
    mutationFn: (q: BankQuestion) => api(`/questions/${q.id}/retired`, { method: "PUT", body: { retired: !q.retired } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ["questions", courseId] }),
  });
  const filter = (name: string, label: string, options: [string, string][]) => (
    <div className="min-w-0 flex-1 basis-40">
      <Select label={label} value={list.value(name)} onChange={(e) => list.setFilter({ [name]: e.target.value })} options={options} />
    </div>
  );

  return (
    <>
      <PageBand title={t("bank.title")} lead={course.data?.title} back={{ to: `/khoa/${courseId}`, label: t("editor.back") }} />
      <PageBody>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <SearchField label={t("bank.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
          </div>
          {filter("kind", t("bank.kind"), [["", t("catalog.all")], ...KINDS.map((k): [string, string] => [k, t(`bank.kind.${k}`)])])}
          {filter("topic", t("bank.topic"), [["", t("catalog.all")], ...topics.map((x): [string, string] => [x, x])])}
          {filter("difficulty", t("bank.difficulty"), [["", t("catalog.all")], ...[1, 2, 3, 4, 5].map((n): [string, string] => [String(n), t("bank.level", { n })])])}
          {filter("state", t("bank.state"), [["", t("bank.active")], ["retired", t("bank.retired")]])}
          <Button look="cta" onClick={() => setEditing("new")}>
            {t("bank.new")}
          </Button>
          <Button onClick={() => setImporting(true)}>{t("qimport.open")}</Button>
        </div>
        {retire.error && (
          <p role="alert" className="font-semibold text-bad">
            {errorText(retire.error)}
          </p>
        )}
        {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
        {!list.rows ? (
          !list.error && <Loading rows={5} />
        ) : list.rows.length === 0 ? (
          list.filtered ? (
            <EmptyState title={t("list.none")} action={<Button onClick={() => list.setFilter(Object.fromEntries(FILTERS.map((f) => [f, null])))}>{t("list.clear")}</Button>} />
          ) : (
            <EmptyState title={t("bank.empty")} hint={t("bank.emptyHint")} />
          )
        ) : (
          <ListFrame list={list}>
            <ul className="border-t-2 border-ink">
              {list.rows.map((q) => (
                <li key={q.id} className="grid grid-cols-[minmax(0,1fr)] gap-2 border-b border-line bg-paper p-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                  <div className="grid min-w-0 gap-1">
                    <button type="button" className="min-h-11 text-left font-semibold break-words underline underline-offset-4" onClick={() => setEditing(q)}>
                      {q.text.length > 200 ? `${q.text.slice(0, 200)}...` : q.text}
                    </button>
                    <p className="flex flex-wrap items-center gap-x-3 text-table text-muted">
                      <span>{t(`bank.kind.${q.kind}`)}</span>
                      <span>{q.topic}</span>
                      <span>{t("bank.level", { n: q.difficulty })}</span>
                      <span>{t("bank.usedIn", { n: q.usedIn })}</span>
                      {q.locked && <StatusTag tone="neutral">{t("bank.lockedTag")}</StatusTag>}
                    </p>
                  </div>
                  <Button disabled={retire.isPending} onClick={() => retire.mutate(q)}>
                    {t(q.retired ? "bank.restore" : "bank.retire")}
                  </Button>
                </li>
              ))}
            </ul>
          </ListFrame>
        )}
        <Pager list={list} />
      </PageBody>
      <Dialog open={importing} onClose={() => setImporting(false)} title={t("qimport.open")}>
        {importing && <QuestionImport courseId={courseId} onClose={() => setImporting(false)} />}
      </Dialog>
      <Dialog open={editing !== null} onClose={() => setEditing(null)} title={t(editing === "new" ? "bank.new" : "bank.edit")}>
        {editing !== null && <QuestionForm courseId={courseId} question={editing === "new" ? null : editing} topics={topics} onClose={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}
