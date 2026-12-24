import { t } from "@/shared/i18n";
import { ApiError, errorText, NetworkError } from "@/shared/lib/api";
import type { ProblemCode } from "@/shared/lib/types";

export const LIMITS = {
  image: { mb: 10, accept: ".png,.jpg,.jpeg,.webp,.gif" },
  video: { mb: 1024, accept: ".mp4,.webm" },
  document: { mb: 50, accept: ".pdf,.docx,.xlsx,.pptx" },
  captions: { mb: 1, accept: ".vtt" },
  scorm: { mb: 500, accept: ".zip" },
} as const;

export type UploadKind = keyof typeof LIMITS;

/** Chặn sớm tệp sai đuôi hoặc quá lớn, khỏi đợi tải xong mới báo. */
export function refuse(file: File, kind: UploadKind) {
  const { mb, accept } = LIMITS[kind];
  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!accept.split(",").includes(extension)) return t("upload.wrongType", { name: file.name, types: accept.replaceAll(",", ", ") });
  if (file.size > mb * 1024 * 1024) return t("upload.tooBig", { name: file.name, mb });
  return "";
}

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
