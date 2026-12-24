import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { t, todayInVietnam } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { Order } from "@/shared/lib/types";
import { Field } from "@/shared/ui/Field";
import { ReasonForm } from "@/shared/ui/ReasonForm";

/** Việc chỉ tài chính và quản trị làm: xác nhận, đổi hạn, hủy. Việc nào cũng ghi lý do. */
export function OrderAdmin({ order: o }: { order: Order }) {
  const client = useQueryClient();
  const [expiresOn, setExpiresOn] = useState("");
  const [notice, setNotice] = useState("");
  if (o.status === "cancelled" || o.status === "refunded") return null;
  const studying = o.seats.learning + o.seats.completed;
  const today = todayInVietnam();
  const done = (message: string) => () => {
    setNotice(message);
    setExpiresOn("");
    void client.invalidateQueries({ queryKey: ["orders"] });
  };
  const setStatus = (status: "confirmed" | "cancelled") => (reason: string) => api(`/orders/${o.id}/status`, { method: "PUT", body: { status, reason } });
  return (
    <section aria-labelledby="order-admin" className="grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-3 border-t-2 border-ink pt-4">
      <h2 id="order-admin" className="text-section">
        {t("orders.admin")}
      </h2>
      <p role="status" className={notice ? "border-l-8 border-ok bg-paper p-3 font-semibold" : "sr-only"}>
        {notice}
      </p>
      {o.status === "quoted" && (
        <ReasonForm start={t("orders.confirm")} label={t("orders.confirm.reason")} hint={t("orders.confirm.hint")} submit={t("orders.confirm.submit", { n: o.seatsTotal })} run={setStatus("confirmed")} onDone={done(t("orders.confirm.done"))} />
      )}
      <ReasonForm
        start={t("orders.extend")}
        label={t("orders.reason")}
        hint={t("orders.reason.hint")}
        submit={t("orders.extend.submit")}
        invalid={expiresOn && expiresOn < today ? t("orders.new.badDate") : undefined}
        extra={<Field label={t("orders.extend.date")} type="date" required min={today} value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />}
        run={(reason) => api(`/orders/${o.id}`, { method: "PUT", body: { expiresOn, reason } })}
        onDone={done(t("orders.extend.done"))}
      />
      {studying > 0 ? (
        <p className="text-table">{t("orders.cancel.blocked", { n: studying })}</p>
      ) : (
        <ReasonForm
          start={t("orders.cancel")}
          label={t("orders.reason")}
          hint={t("orders.cancel.hint", { n: o.seats.invited })}
          submit={t("orders.cancel.submit", { number: o.number })}
          run={setStatus("cancelled")}
          onDone={done(t("orders.cancel.done"))}
        />
      )}
    </section>
  );
}
