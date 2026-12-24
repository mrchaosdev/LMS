import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { formatDate, t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { PathDetail, PathLearner } from "@/shared/lib/work";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Field } from "@/shared/ui/Field";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Meter } from "@/shared/ui/Meter";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { StatusTag } from "@/shared/ui/StatusTag";
import { TextArea } from "@/shared/ui/TextArea";

const TONE = { behind: "bad", active: "wait", done: "ok" } as const;

function Assign({ path, onDone }: { path: PathDetail; onDone: () => void }) {
  const [text, setText] = useState("");
  const [due, setDue] = useState("");
  const emails = [...new Set(text.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
  const invalid = emails.filter((e) => !/^[^@]+@[^@]+\.[^@]+$/.test(e));
  const assign = useMutation({
    mutationFn: () => api<{ assigned: number; unknown: string[] }>(`/paths/${path.id}/learners`, { method: "POST", body: { emails, dueOn: due || null } }),
    onSuccess: (result) => {
      setText(result.unknown.join("\n"));
      onDone();
    },
  });
  const ready = emails.length > 0 && emails.length <= 500 && invalid.length === 0;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (ready && !assign.isPending) assign.mutate();
  };
  return (
    <form className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-3" onSubmit={send}>
      <h2 className="text-section font-bold">{t("path.assign")}</h2>
      <TextArea label={t("path.emails")} hint={t("path.emailsHint")} rows={4} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} />
      {invalid.length > 0 && (
        <p role="alert" className="text-table font-semibold break-all text-bad">
          {t("path.badEmails", { list: invalid.slice(0, 5).join(", ") })}
        </p>
      )}
      <div className="max-w-60">
        <Field label={t("padm.due")} hint={t("padm.dueHint")} type="date" value={due} onChange={(e) => setDue(e.target.value)} />
      </div>
      {assign.data && (
        <div role="status" className="border-l-8 border-ok bg-paper p-3">
          <p className="font-semibold">{t("path.assigned", { n: assign.data.assigned })}</p>
          {assign.data.unknown.length > 0 && <p className="break-all">{t("path.unknown", { list: assign.data.unknown.join(", ") })}</p>}
        </div>
      )}
      <ErrorLine error={assign.error} />
      <Button type="submit" look="primary" className="justify-self-start" disabled={!ready || assign.isPending}>
        {t("path.assignButton", { n: emails.length })}
      </Button>
    </form>
  );
}

export function Learners({ path }: { path: PathDetail }) {
  const client = useQueryClient();
  const list = useList<PathLearner>(["path-learners", path.id], `/paths/${path.id}/learners`, { filters: ["q", "state"] });
  const [asking, setAsking] = useState<PathLearner | null>(null);
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["path-learners", path.id] });
    void client.invalidateQueries({ queryKey: ["path", path.id] });
    void client.invalidateQueries({ queryKey: ["paths"] });
  };
  const remove = useMutation({
    mutationFn: (userId: string) => api(`/paths/${path.id}/learners/${userId}`, { method: "DELETE" }),
    onSuccess: () => {
      setAsking(null);
      refresh();
    },
  });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {path.canEdit && !path.retired && <Assign path={path} onDone={refresh} />}
      <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <h2 className="text-section font-bold">{t("path.learners")}</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-64">
            <SearchField label={t("path.findLearner")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
          </div>
          <div className="min-w-0 basis-52">
            <Select
              label={t("padm.progress")}
              value={list.value("state")}
              onChange={(e) => list.setFilter({ state: e.target.value })}
              options={[["", t("catalog.all")], ...(["behind", "active", "done"] as const).map((s): [string, string] => [s, t(`path.learner.${s}`)])]}
            />
          </div>
        </div>
        {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
        {!list.rows ? (
          !list.error && <Loading rows={4} />
        ) : list.total === 0 ? (
          list.filtered ? (
            <EmptyState title={t("list.none")} action={<Button onClick={() => list.setFilter({ q: null, state: null })}>{t("list.clear")}</Button>} />
          ) : (
            <EmptyState title={t("path.noLearners")} />
          )
        ) : (
          <ListFrame list={list}>
            <ul className="border-t-2 border-ink">
              {list.rows.map((l) => (
                <li key={l.userId} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-paper px-4 py-3">
                  <span className="min-w-0 flex-1 basis-56">
                    <b className="block break-words">{l.fullName}</b>
                    <span className="text-table break-all text-muted">{l.email}</span>
                  </span>
                  <span className="grid w-40 gap-1 text-table">
                    <span className="tabular-nums">{t("path.done", { done: l.done, total: l.total })}</span>
                    <Meter value={l.done} max={l.total} />
                  </span>
                  {l.dueOn && <span className="text-table">{t("myreq.due", { date: formatDate(l.dueOn) })}</span>}
                  <StatusTag tone={TONE[l.state]}>{t(`path.learner.${l.state}`)}</StatusTag>
                  {path.canEdit && (
                    <Button aria-label={t("path.removeName", { name: l.fullName })} onClick={() => setAsking(l)}>
                      {t("path.remove")}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </ListFrame>
        )}
        <Pager list={list} />
      </section>
      {asking && (
        <Dialog open onClose={() => setAsking(null)} title={t("path.askRemove", { name: asking.fullName })} description={t("path.askRemoveHint")}>
          <div className="grid gap-3">
            <ErrorLine error={remove.error} />
            <div className="flex flex-wrap gap-2">
              <Button look="primary" disabled={remove.isPending} onClick={() => remove.mutate(asking.userId)}>
                {t("path.remove")}
              </Button>
              <Button onClick={() => setAsking(null)}>{t("reason.keep")}</Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
