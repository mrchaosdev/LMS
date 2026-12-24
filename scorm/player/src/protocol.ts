/** Phần dùng chung của trang LMS và khung chạy. */

export const READY = "lms-scorm:ready";
export const INIT = "lms-scorm:init";

export interface InitMessage {
  type: typeof INIT;
  launchUrl: string;
  initialValues: Record<string, unknown>;
}

/** Origin duy nhất được phép trao đổi. Không bao giờ là "*". */
export function contentOrigin(url: string): string {
  const u = new URL(url);
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (u.protocol !== "https:" && !(local && u.protocol === "http:")) {
    throw new Error("content origin must use https");
  }
  return u.origin;
}
