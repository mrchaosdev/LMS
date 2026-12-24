import { t } from "@/shared/i18n";
import { ApiError, errorText, NetworkError } from "./api";
import type { ProblemCode } from "./types";

/** fetch không báo tiến độ gửi nên phải dùng XMLHttpRequest. Hủy bằng `signal`. */
export function sendFile<T>(path: string, file: File, type: string, signal: AbortSignal, onPercent: (n: number) => void) {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api${path}`);
    xhr.setRequestHeader("Content-Type", type);
    xhr.setRequestHeader("Accept", "application/json, application/problem+json");
    xhr.upload.onprogress = (e) => e.lengthComputable && onPercent(Math.floor((e.loaded / e.total) * 100));
    xhr.onerror = () => reject(new NetworkError("network"));
    xhr.onabort = () => reject(new DOMException("aborted", "AbortError"));
    xhr.onload = () => {
      let body: { code?: ProblemCode; title?: string; fields?: Record<string, string> } = {};
      try {
        body = JSON.parse(xhr.responseText) as typeof body;
      } catch {
        // Máy chủ trung gian trả trang lỗi không phải JSON.
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve(body as T);
      else reject(new ApiError(xhr.status, body.code ?? (xhr.status >= 502 ? "unavailable" : "internal"), body.title ?? "", body.fields ?? {}));
    };
    signal.addEventListener("abort", () => xhr.abort());
    xhr.send(file);
  });
}

export const uploadError = (error: unknown) => (error instanceof NetworkError ? t("upload.offline") : errorText(error));
