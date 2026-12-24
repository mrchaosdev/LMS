import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Field } from "@/shared/ui/Field";
import { Loading } from "@/shared/ui/Loading";
import { AssignmentForm } from "./AssignmentForm";
import { versionKey, type AssignmentDraft, type Version } from "./types";

function NewAssignment({ version, onMade }: { version: Version; onMade: (id: string) => void }) {
  const client = useQueryClient();
  const [title, setTitle] = useState("");
  const add = useMutation({
    mutationFn: () => api<AssignmentDraft>(`/course-versions/${version.id}/assignments`, { method: "POST", body: { title: title.trim() } }),
    onSuccess: async (made) => {
      client.setQueryData(["assignment", made.id], made);
      await client.invalidateQueries({ queryKey: versionKey(version.id) });
      setTitle("");
      onMade(made.id);
    },
  });
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (title.trim() && !add.isPending) add.mutate();
  };
  return (
    <form className="flex max-w-[70ch] flex-wrap items-end gap-3" onSubmit={send}>
      <div className="min-w-0 flex-1 basis-56">
        <Field label={t("asg.newTitle")} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <Button type="submit" look="primary" disabled={!title.trim() || add.isPending}>
        {t("asg.create")}
      </Button>
      <ErrorLine error={add.error} />
    </form>
  );
}

export function AssignmentsTab({ version, onDirty }: { version: Version; onDirty: (dirty: boolean) => void }) {
  const [params, setParams] = useSearchParams();
  const [loads, setLoads] = useState(0);
  const open = version.assignments.find((a) => a.id === params.get("de"))?.id ?? "";
  const show = (id: string) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        if (id) next.set("de", id);
        else next.delete("de");
        return next;
      },
      { preventScrollReset: true },
    );
  const item = useQuery({ queryKey: ["assignment", open], queryFn: ({ signal }) => api<AssignmentDraft>(`/assignments/${open}`, { signal }), enabled: open !== "", refetchOnWindowFocus: false });

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <h2 className="text-section font-bold">{t("editor.tab.assignments")}</h2>
      {version.assignments.length === 0 ? (
        <EmptyState title={t("asg.empty")} {...(version.can.edit ? { hint: t("asg.emptyHint") } : {})} />
      ) : (
        <ul className="border-t-2 border-ink">
          {version.assignments.map((a) => (
            <li key={a.id} className="border-b border-line">
              <button type="button" aria-expanded={open === a.id} className={`block min-h-11 w-full px-3 py-2 text-left hover:bg-selected ${open === a.id ? "bg-selected" : "bg-paper"}`} onClick={() => show(open === a.id ? "" : a.id)}>
                <b className="block break-words">{a.title}</b>
                <span className="text-table text-muted">{t("asg.facts", { points: a.points, percent: a.passPercent, peers: a.peerReviews })}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open !== "" &&
        (item.data ? (
          <AssignmentForm key={`${item.data.id}-${loads}`} version={version} item={item.data} onDirty={onDirty} onClose={() => show("")} onReload={() => void item.refetch().then(() => setLoads((n) => n + 1))} />
        ) : item.error ? (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        ) : (
          <Loading rows={5} />
        ))}
      {version.can.edit && <NewAssignment version={version} onMade={show} />}
    </div>
  );
}
