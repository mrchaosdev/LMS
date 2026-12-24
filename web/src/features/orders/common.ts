import { formatDate, getLang, t, todayInVietnam } from "@/shared/i18n";
import { useMe } from "@/shared/lib/session";
import type { Order } from "@/shared/lib/types";

export const ORDER_STATUSES = ["quoted", "confirmed", "paid", "cancelled", "refunded"] as const;
export const TONE = { quoted: "wait", confirmed: "ok", paid: "ok", cancelled: "bad", refunded: "neutral" } as const;
/** Thứ tự đoạn trên thanh ghế: xong trước, chưa giao sau cùng. */
export const SEAT_STATES = ["completed", "learning", "invited", "unassigned"] as const;

export const money = (value: number) => new Intl.NumberFormat(getLang(), { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(value);

/** Tài chính và quản trị của TÜV NORD. Chỉ để gợi ý nút, máy chủ tự kiểm quyền. */
export function useStaff() {
  const { data: me } = useMe();
  return me?.roles.some((r) => r.role === "finance" || r.role === "admin") ?? false;
}

export const expired = (o: Order) => (o.status === "confirmed" || o.status === "paid") && o.expiresOn < todayInVietnam();

/** Vì sao chưa giao chỗ được và ai xử lý. `null` khi đơn đang mở. */
export function closedReason(o: Order, staff: boolean): string | null {
  if (o.open) return null;
  const who = staff ? "staff" : "buyer";
  if (o.status === "quoted") return t(`orders.closed.quoted.${who}`);
  if (o.status === "cancelled") return t("orders.closed.cancelled");
  if (o.status === "refunded") return t("orders.closed.refunded");
  if (expired(o)) return t(`orders.closed.expired.${who}`, { date: formatDate(o.expiresOn) });
  return t("orders.closed.other");
}
