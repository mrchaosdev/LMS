import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import type { Order, Seat } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { DataTable, type Column } from "@/shared/ui/DataTable";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { SEAT_STATES } from "./common";
import { SeatBar, Swatch } from "./SeatBar";
import { ReleaseDialog, ReplaceDialog } from "./SeatDialogs";

export function SeatList({ order: o }: { order: Order }) {
  const client = useQueryClient();
  const list = useList<Seat>(["orders", "seats", o.id], `/orders/${o.id}/seats`, { filters: ["q", "state"] });
  const state = list.value("state");
  const [dialog, setDialog] = useState<{ kind: "replace" | "release"; seat: Seat } | null>(null);
  const [notice, setNotice] = useState("");

  const resend = useMutation({
    mutationFn: (seat: Seat) => api(`/seats/${seat.id}/invitation`, { method: "POST" }),
    onMutate: () => setNotice(""),
    onSuccess: (_, seat) => setNotice(t("seats.resent", { email: seat.email ?? "" })),
  });
  const done = (message: string) => {
    setDialog(null);
    resend.reset();
    setNotice(message);
    void client.invalidateQueries({ queryKey: ["orders"] });
    list.top.current?.focus();
  };

  const columns: Column<Seat>[] = [
    {
      key: "who",
      header: t("seats.col.who"),
      cell: (s) =>
        s.fullName ? (
          <>
            <b className="block font-semibold break-words">{s.fullName}</b>
            <span className="break-all">{s.email}</span>
          </>
        ) : (
          <span className="text-muted">{t("seats.nobody")}</span>
        ),
    },
    { key: "seat", header: t("seats.col.seat"), cell: (s) => s.position },
    {
      key: "state",
      header: t("seats.col.state"),
      cell: (s) => (
        <>
          <span className="inline-flex items-center gap-2 font-semibold">
            <Swatch state={s.state} />
            {t(`seats.state.${s.state}`)}
          </span>
          {s.passed !== null && <span className={`block ${s.passed ? "text-ok" : "text-bad"}`}>{t(s.passed ? "seats.passed" : "seats.failed")}</span>}
          {s.certificateCode && (
            <Link to={`/chung-chi/${s.certificateCode}`} className="flex min-h-11 items-center underline underline-offset-4">
              {t("seats.certificate")}
            </Link>
          )}
        </>
      ),
    },
    {
      key: "actions",
      header: t("seats.col.actions"),
      cell: (s) => {
        if (s.state === "learning" || s.state === "completed") return <span className="text-muted">{t("seats.locked")}</span>;
        if (s.state !== "invited" || !o.open) return <span className="text-muted">{t("seats.none")}</span>;
        const name = s.fullName ?? "";
        return (
          <span className="flex flex-wrap gap-2">
            <Button aria-label={t("seats.resendOf", { name })} disabled={resend.isPending && resend.variables?.id === s.id} onClick={() => resend.mutate(s)}>
              {t("seats.resend")}
            </Button>
            <Button aria-label={t("seats.replaceOf", { name })} onClick={() => setDialog({ kind: "replace", seat: s })}>
              {t("seats.replace")}
            </Button>
            <Button aria-label={t("seats.releaseOf", { name })} onClick={() => setDialog({ kind: "release", seat: s })}>
              {t("seats.release")}
            </Button>
          </span>
        );
      },
    },
  ];

  return (
    <section aria-labelledby="seats" className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <h2 id="seats" className="text-section">
        {t("orders.seats", { n: o.seatsTotal })}
      </h2>
      <SeatBar order={o} />
      <div role="group" aria-label={t("seats.col.state")} className="flex flex-wrap gap-2">
        {(["", ...SEAT_STATES] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={state === s}
            onClick={() => list.setFilter({ state: s || null })}
            className="flex min-h-11 items-center gap-2 rounded-field border border-control bg-paper px-3 font-semibold hover:bg-selected aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-paper"
          >
            {s && <Swatch state={s} />}
            {s ? t(`orders.count.${s}`, { n: o.seats[s] }) : t("orders.count.all", { n: o.seatsTotal })}
          </button>
        ))}
      </div>
      <div className="max-w-md">
        <SearchField label={t("seats.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
      </div>
      <p role="status" className={notice ? "border-l-8 border-ok bg-paper p-3 font-semibold break-words" : "sr-only"}>
        {notice}
      </p>
      {resend.error && (
        <p role="alert" className="border-l-8 border-bad bg-paper p-3 font-semibold text-bad">
          {errorText(resend.error)}
        </p>
      )}
      <div>
        <ListFrame list={list}>
          <DataTable
            label={t("orders.seats", { n: o.seatsTotal })}
            columns={columns}
            rows={list.rows}
            rowKey={(s) => s.id}
            error={list.error}
            onRetry={list.refetch}
            empty={{ title: t("list.none"), action: <Button onClick={() => list.setFilter({ q: null, state: null })}>{t("list.clear")}</Button> }}
          />
        </ListFrame>
        <Pager list={list} />
      </div>
      {dialog?.kind === "replace" && <ReplaceDialog seat={dialog.seat} onClose={() => setDialog(null)} onDone={done} />}
      {dialog?.kind === "release" && <ReleaseDialog seat={dialog.seat} onClose={() => setDialog(null)} onDone={done} />}
    </section>
  );
}
