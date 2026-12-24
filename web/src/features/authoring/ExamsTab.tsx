import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Field } from "@/shared/ui/Field";
import { Loading } from "@/shared/ui/Loading";
import { ExamForm } from "./ExamForm";
import { versionKey, type ExamDraft, type Version } from "./types";

function NewExam({ version, onMade }: { version: Version; onMade: (id: string) => void }) {
  const client = useQueryClient();
  const [title, setTitle] = useState("");
  const add = useMutation({
    // Số ban đầu hợp lệ, sửa trong đề ngay sau khi tạo.
    mutationFn: () => api<ExamDraft>(`/course-versions/${version.id}/exams`, { method: "POST", body: { title: title.trim(), durationMinutes: 30, passPercent: 70, maxAttempts: 2, questions: [] } }),
    onSuccess: async (made) => {
      client.setQueryData(["exam", made.id], made);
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
        <Field label={t("exam2.newTitle")} maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <Button type="submit" look="primary" disabled={!title.trim() || add.isPending}>
        {t("exam2.create")}
      </Button>
      {add.error && (
        <p role="alert" className="w-full font-semibold text-bad">
          {errorText(add.error)}
        </p>
      )}
    </form>
  );
}

export function ExamsTab({ version, onDirty }: { version: Version; onDirty: (dirty: boolean) => void }) {
  const [params, setParams] = useSearchParams();
  const [loads, setLoads] = useState(0);
  const open = version.exams.find((e) => e.id === params.get("de"))?.id ?? "";
  const show = (id: string) =>
    setParams(
      (now) => {
        const next = new URLSearchParams(now);
        ["nh.q", "nh.page"].forEach((k) => next.delete(k));
        if (id) next.set("de", id);
        else next.delete("de");
        return next;
      },
      { preventScrollReset: true },
    );
  const exam = useQuery({ queryKey: ["exam", open], queryFn: ({ signal }) => api<ExamDraft>(`/exams/${open}`, { signal }), enabled: open !== "" });

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-section font-bold">{t("editor.tab.exams")}</h2>
        {!version.can.review && <Link to={`/khoa/${version.course.id}/cau-hoi`} className="inline-flex min-h-11 items-center underline underline-offset-4">
          {t("exam2.openBank")}
        </Link>}
      </div>
      {version.exams.length === 0 ? (
        <EmptyState title={t("exam2.empty")} {...(version.can.edit ? { hint: t("exam2.emptyHint") } : {})} />
      ) : (
        <ul className="border-t-2 border-ink">
          {version.exams.map((e) => (
            <li key={e.id} className="border-b border-line">
              <button type="button" aria-expanded={open === e.id} className={`block min-h-11 w-full px-3 py-2 text-left hover:bg-selected ${open === e.id ? "bg-selected" : "bg-paper"}`} onClick={() => show(open === e.id ? "" : e.id)}>
                <b className="block break-words">{e.title}</b>
                <span className="text-table text-muted">{t("exam2.facts", { questions: e.questions, points: e.points, minutes: e.durationMinutes, percent: e.passPercent, attempts: e.maxAttempts })}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open !== "" &&
        (exam.data ? (
          <ExamForm key={`${exam.data.id}-${loads}`} version={version} exam={exam.data} onDirty={onDirty} onClose={() => show("")} onReload={() => void exam.refetch().then(() => setLoads((n) => n + 1))} />
        ) : exam.error ? (
          <ErrorState error={exam.error} onRetry={() => void exam.refetch()} />
        ) : (
          <Loading rows={5} />
        ))}
      {version.can.edit && <NewExam version={version} onMade={show} />}
    </div>
  );
}
