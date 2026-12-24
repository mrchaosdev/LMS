import { getLang, t, type Key } from "@/shared/i18n";
import type { ProblemCode } from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ProblemCode,
    readonly title: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(title);
  }
}

export class NetworkError extends Error {}

type AuthFailure = "unauthenticated" | "mfa_required";
let onAuthFailure: (code: AuthFailure) => void = () => {};
/** app/ đăng ký cách đưa người dùng về đăng nhập. */
export function setAuthFailureHandler(handler: (code: AuthFailure) => void) {
  onAuthFailure = handler;
}

type Options = { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown; quiet?: boolean; signal?: AbortSignal; keepalive?: boolean; idempotencyKey?: string };

export async function api<T = void>(path: string, { method = "GET", body, quiet = false, signal, keepalive = false, idempotencyKey }: Options = {}): Promise<T> {
  const init: RequestInit = { method, credentials: "same-origin", headers: { Accept: "application/json, application/problem+json" } };
  if (body !== undefined) {
    // File gửi nguyên khối, kiểu lấy theo Blob.
    const file = body instanceof Blob;
    init.body = file ? body : JSON.stringify(body);
    init.headers = { ...init.headers, "Content-Type": file ? body.type : "application/json" };
  }
  if (idempotencyKey) init.headers = { ...init.headers, "Idempotency-Key": idempotencyKey };
  if (signal) init.signal = signal;
  if (keepalive) init.keepalive = true;

  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch (cause) {
    if (signal?.aborted) throw cause;
    throw new NetworkError("network", { cause });
  }

  if (!response.ok) {
    const error = await toError(response);
    if (!quiet && (error.code === "unauthenticated" || error.code === "mfa_required")) onAuthFailure(error.code);
    throw error;
  }
  const text = await response.text();
  return (text && response.headers.get("content-type")?.includes("json") ? JSON.parse(text) : undefined) as T;
}

/** Tải file qua fetch để biết đang tạo và đọc được lỗi, rồi mới giao cho trình duyệt lưu. */
export async function download(path: string, fallbackName: string) {
  let response: Response;
  let blob: Blob;
  try {
    response = await fetch(`/api${path}`, { credentials: "same-origin" });
    if (!response.ok) {
      const error = await toError(response);
      if (error.code === "unauthenticated" || error.code === "mfa_required") onAuthFailure(error.code);
      throw error;
    }
    blob = await response.blob();
  } catch (cause) {
    throw cause instanceof ApiError ? cause : new NetworkError("network", { cause });
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = /filename="?([^";]+)"?/.exec(response.headers.get("content-disposition") ?? "")?.[1] ?? fallbackName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

async function toError(response: Response): Promise<ApiError> {
  if (response.headers.get("content-type")?.includes("application/problem+json")) {
    const p = (await response.json().catch(() => null)) as { code?: ProblemCode; title?: string; fields?: Record<string, string> } | null;
    if (p?.code) return new ApiError(response.status, p.code, p.title ?? "", p.fields ?? {});
  }
  // Máy chủ trung gian trả lỗi không theo hợp đồng.
  const code: ProblemCode = response.status === 429 ? "rate_limited" : response.status >= 502 ? "unavailable" : "internal";
  return new ApiError(response.status, code, "");
}

/** Câu để hiển thị. Tiêu đề của máy chủ viết bằng tiếng Việt, tiếng Anh dịch theo mã. */
export function errorText(error: unknown): string {
  if (error instanceof NetworkError) return t("err.network");
  if (!(error instanceof ApiError)) return t("err.unknown");
  if (getLang() === "vi" && error.title) return error.title;
  const known: ProblemCode[] = ["unauthenticated", "forbidden", "not_found", "invalid", "bad_credentials", "mfa_required", "rate_limited", "conflict", "unavailable", "class_full", "already_released", "enrollment_expired", "no_attempts_left", "attempt_closed", "deadline_passed", "not_enough_seats", "order_closed", "seat_in_use", "file_rejected", "class_cancelled", "version_locked", "version_incomplete", "package_rejected", "submission_closed", "in_use", "requirements_missing"];
  return t(known.includes(error.code) ? (`err.code.${error.code}` as Key) : "err.code.other");
}
