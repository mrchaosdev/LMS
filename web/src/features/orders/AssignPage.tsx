import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { useIdempotencyKey } from "@/shared/lib/idempotency";
import type { Order } from "@/shared/lib/types";
import { Button, buttonClass } from "@/shared/ui/Button";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { closedReason } from "./common";
import { useStaff } from "@/shared/lib/session";
import { OrderGate } from "./OrderGate";
import { PreviewList } from "./PreviewList";
import { check, type Row } from "./rows";
import { Source } from "./Source";
import { useOrder } from "./useOrder";

function Assign({ order: o }: { order: Order }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const keyFor = useIdempotencyKey();
  const [params] = useSearchParams();
  const [rows, setRows] = useState<Row[] | null>(null);
  const checked = useMemo(() => check(rows ?? []), [rows]);
  const good = checked.filter((r) => !r.error);
  const bad = checked.length - good.length;
  const free = o.seats.unassigned;
  const over = good.length - free;

  const assign = useMutation({
    mutationFn: (sent: Row[]) => {
      const body = { people: sent.map((r) => ({ email: r.email.trim().toLowerCase(), fullName: r.fullName.trim() })) };
      return api<{ assigned: number }>(`/orders/${o.id}/seats`, { method: "POST", body, idempotencyKey: keyFor(body) });
    },
    onSuccess: ({ assigned }) => {
      void client.invalidateQueries({ queryKey: ["orders"] });
      void navigate(`/don/${o.id}`, { state: { notice: t("assign.done", { n: assigned }) } });
    },
    onError: (error, sent) => {
      if (!(error instanceof ApiError)) return;
      if (error.code === "not_enough_seats" || error.code === "order_closed") void client.invalidateQueries({ queryKey: ["orders"] });
      // `people.<vị trí>` tính theo danh sách đã gửi.
      const flagged = new Map(Object.keys(error.fields).flatMap((key) => {
        const line = sent[Number(/^people\.(\d+)/.exec(key)?.[1] ?? -1)]?.line;
        return line === undefined ? [] : [[line, key] as const];
      }));
      if (flagged.size) setRows((all) => all && all.map((r) => (flagged.has(r.line) ? { ...r, server: t("assign.fix.server") } : r)));
    },
  });
  const change = (next: Row[] | null) => {
    assign.reset();
    setRows(next);
  };

  if (!rows) return <Source orderId={o.id} excel={params.get("cach") === "excel"} onRows={change} />;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-section">{t("assign.preview", { n: checked.length })}</h2>
        <Button onClick={() => change(null)}>{t("assign.again")}</Button>
      </div>
      <PreviewList rows={checked} onSave={(row) => change(rows.map((r) => (r.line === row.line ? row : r)))} onRemove={(line) => change(rows.filter((r) => r.line !== line))} />
      <div className="grid justify-items-start gap-2 border-t-2 border-ink pt-4">
        <div role="status" className="grid gap-1 font-semibold">
          <p>{t("assign.count", { good: good.length, free })}</p>
          {bad > 0 && <p className="text-bad">{t("assign.skipped", { n: bad })}</p>}
          {over > 0 && <p className="text-bad">{t("assign.over", { n: over })}</p>}
          {good.length > 5000 && <p className="text-bad">{t("assign.tooMany")}</p>}
        </div>
        {assign.error && (
          <p role="alert" className="border-l-8 border-bad bg-paper p-3 font-semibold text-bad">
            {errorText(assign.error)} {assign.error instanceof ApiError ? "" : t("assign.retrySafe")}
          </p>
        )}
        <Button look="cta" disabled={assign.isPending || good.length === 0 || over > 0 || good.length > 5000} onClick={() => assign.mutate(good)}>
          {assign.isPending ? t("assign.sending") : t("assign.submit", { n: good.length })}
        </Button>
        <p className="text-table text-muted">{t("assign.mail")}</p>
      </div>
    </>
  );
}

export function AssignPage() {
  const staff = useStaff();
  const order = useOrder();
  const o = order.data;
  if (!o) return <OrderGate error={order.error} onRetry={() => void order.refetch()} />;
  const closed = closedReason(o, staff) ?? (o.seats.unassigned === 0 ? t("assign.noneFree") : null);
  return (
    <>
      <PageBand
        title={t("orders.assign")}
        lead={`${staff ? o.organizationName : o.classTitle}. ${t("orders.number", { number: o.number })}`}
        meta={<p>{t("orders.free", { n: o.seats.unassigned, total: o.seatsTotal })}</p>}
        back={{ to: `/don/${o.id}`, label: t("assign.back") }}
      />
      <PageBody>
        {closed ? (
          <div className="grid justify-items-start gap-3 border-l-8 border-signal bg-paper p-4">
            <p className="font-semibold">{closed}</p>
            <Link to={`/don/${o.id}`} className={buttonClass()}>
              {t("assign.back")}
            </Link>
          </div>
        ) : (
          <Assign order={o} />
        )}
      </PageBody>
    </>
  );
}
