import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { formatDate, t } from "@/shared/i18n";
import { api, ApiError } from "@/shared/lib/api";
import type { ClassDetail } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Field } from "@/shared/ui/Field";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { BlockedList, type EnrollResult } from "./BlockedList";
import { classKey, learnersKey } from "./queries";

type Entry = { id: string; position: number; fullName: string; email: string; createdAt: string };

export function WaitlistTab({ detail }: { detail: ClassDetail }) {
  const client = useQueryClient();
  const list = useList<Entry>(["waitlist", detail.id], `/classes/${detail.id}/waitlist`);
  const free = (list.data as { free?: number } | undefined)?.free ?? 0;
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [count, setCount] = useState("1");
  const [asking, setAsking] = useState(false);
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["waitlist", detail.id] });
    void client.invalidateQueries({ queryKey: classKey(detail.id) });
    void client.invalidateQueries({ queryKey: learnersKey(detail.id) });
  };
  const add = useMutation({
    mutationFn: () => api(`/classes/${detail.id}/waitlist`, { method: "POST", body: { email: email.trim(), fullName: name.trim() } }),
    onSuccess: () => {
      setEmail("");
      setName("");
      refresh();
    },
  });
  const remove = useMutation({ mutationFn: (id: string) => api(`/waitlist/${id}`, { method: "DELETE" }), onSettled: refresh });
  const enroll = useMutation({
    mutationFn: (n: number) => api<EnrollResult>(`/classes/${detail.id}/waitlist/enrollment`, { method: "POST", body: { count: n } }),
    onSuccess: () => setAsking(false),
    onSettled: refresh,
  });
  const n = Number(count);
  const max = Math.min(200, free, list.total);
  const good = Number.isInteger(n) && n >= 1 && n <= max;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (email.trim() && name.trim() && !add.isPending) add.mutate();
  };
  const fields = add.error instanceof ApiError ? add.error.fields : {};

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {enroll.data && (
        <div className="grid gap-2 border-l-8 border-ok bg-paper p-4">
          <p role="status" className="font-semibold">
            {t("cls.enroll.done", { added: enroll.data.added, already: enroll.data.already })}
          </p>
          <BlockedList blocked={enroll.data.blocked} />
        </div>
      )}
      {list.total > 0 && (
        <section className="flex flex-wrap items-end gap-3 bg-paper p-4">
          <p className="w-full font-semibold">{t("wait.free", { free, waiting: list.total })}</p>
          {max > 0 && (
            <>
              <div className="max-w-40">
                <Field label={t("wait.count")} inputMode="numeric" value={count} onChange={(e) => setCount(e.target.value.replace(/\D/g, ""))} />
              </div>
              <Button look="primary" disabled={!good} onClick={() => setAsking(true)}>
                {t("wait.enroll", { n: good ? n : 0 })}
              </Button>
            </>
          )}
        </section>
      )}
      <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <ErrorLine error={remove.error} />
        {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
        {!list.rows ? (
          !list.error && <Loading rows={3} />
        ) : list.total === 0 ? (
          <EmptyState title={t("wait.empty")} hint={t("wait.emptyHint")} />
        ) : (
          <ListFrame list={list}>
            <ol className="border-t-2 border-ink">
              {list.rows.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-paper px-4 py-2">
                  <b className="w-10 tabular-nums">{e.position}</b>
                  <span className="min-w-0 flex-1 basis-48">
                    <b className="block break-words">{e.fullName}</b>
                    <span className="text-table break-all text-muted">
                      {e.email}. {t("wait.since", { date: formatDate(e.createdAt) })}
                    </span>
                  </span>
                  <Button disabled={remove.isPending} aria-label={t("wait.removeName", { name: e.fullName })} onClick={() => remove.mutate(e.id)}>
                    {t("wait.remove")}
                  </Button>
                </li>
              ))}
            </ol>
          </ListFrame>
        )}
        <Pager list={list} />
      </section>
      <form className="grid max-w-3xl grid-cols-[minmax(0,1fr)] items-start gap-3 sm:grid-cols-2" onSubmit={send}>
        <h2 className="text-section font-bold sm:col-span-2">{t("wait.add")}</h2>
        <Field label={t("wait.name")} maxLength={200} value={name} error={fields.fullName} onChange={(e) => setName(e.target.value)} />
        <Field label={t("wait.email")} type="email" maxLength={254} value={email} error={fields.email} onChange={(e) => setEmail(e.target.value)} />
        <div className="grid justify-items-start gap-2 sm:col-span-2">
          <ErrorLine error={add.error} />
          <Button type="submit" disabled={!email.trim() || !name.trim() || add.isPending}>
            {t("wait.addButton")}
          </Button>
        </div>
      </form>
      {asking && (
        <Dialog open onClose={() => setAsking(false)} title={t("wait.ask", { n })} description={t("cls.enroll.mail")}>
          <div className="grid gap-3">
            <ErrorLine error={enroll.error} />
            <div className="flex flex-wrap gap-2">
              <Button look="primary" disabled={enroll.isPending} onClick={() => enroll.mutate(n)}>
                {t("wait.enroll", { n })}
              </Button>
              <Button onClick={() => setAsking(false)}>{t("reason.keep")}</Button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
