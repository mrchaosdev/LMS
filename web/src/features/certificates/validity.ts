import { todayInVietnam } from "@/shared/i18n";
import type { Certificate } from "@/shared/lib/types";

export type Validity = "valid" | "expired" | "withdrawn" | "replaced";

export const validity = (c: Certificate): Validity =>
  c.status !== "valid" ? c.status : c.expiresOn !== null && c.expiresOn < todayInVietnam() ? "expired" : "valid";

export const verifyUrl = (code: string) => `${window.location.origin}/chung-chi/${encodeURIComponent(code)}`;
