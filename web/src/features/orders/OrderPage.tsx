import { Link, useLocation } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import { buttonClass } from "@/shared/ui/Button";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { closedReason, expired, money, useStaff } from "./common";
import { OrderAdmin } from "./OrderAdmin";
import { OrderGate } from "./OrderGate";
import { SeatList } from "./SeatList";
import { useOrder } from "./useOrder";

export function OrderPage() {
  const staff = useStaff();
  const order = useOrder();
  const notice = (useLocation().state as { notice?: string } | null)?.notice;
  const o = order.data;
  if (!o) return <OrderGate error={order.error} onRetry={() => void order.refetch()} />;
  const closed = closedReason(o, staff);
  const free = o.seats.unassigned;
  return (
    <>
      <PageBand
        title={o.organizationName}
        lead={`${t("orders.number", { number: o.number })}. ${expired(o) ? t("orders.status.expired") : t(`orders.status.${o.status}`)}`}
        back={{ to: "/don", label: t("orders.back") }}
        meta={
          <>
            <p>
              {o.classTitle} ({o.classCode}), {t("orders.dates", { from: formatDate(o.startsOn), to: formatDate(o.endsOn) })}
            </p>
            <p className="text-table">
              {t("orders.until", { date: formatDate(o.expiresOn) })}. {t("orders.new.total", { total: money(o.seatsTotal * o.unitPriceVnd), n: o.seatsTotal, price: money(o.unitPriceVnd) })}
            </p>
          </>
        }
        aside={
          <div className="grid justify-items-start gap-3 lg:justify-items-end lg:text-right">
            <p className="text-section font-bold">{free > 0 ? t("orders.free", { n: free, total: o.seatsTotal }) : t("orders.allGiven", { total: o.seatsTotal })}</p>
            {closed && <p className="max-w-[48ch] border-l-8 border-signal pl-3 text-left">{closed}</p>}
            <div className="flex flex-wrap gap-2">
              {o.open && free > 0 && (
                <Link to={`/don/${o.id}/giao-cho`} className={buttonClass("cta")}>
                  {t("orders.assign")}
                </Link>
              )}
              <a href={`/api/orders/${o.id}/report.xlsx`} download className={buttonClass()}>
                {t("orders.report")}
              </a>
            </div>
          </div>
        }
      />
      <PageBody>
        {notice && (
          <p role="status" className="border-l-8 border-ok bg-paper p-3 font-semibold">
            {notice}
          </p>
        )}
        <SeatList order={o} />
        {staff && <OrderAdmin order={o} />}
      </PageBody>
    </>
  );
}
