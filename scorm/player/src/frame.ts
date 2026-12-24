/** Khung chạy ở origin nội dung: dựng window.API rồi mới nạp bài trong iframe con. */

import { CrossFrameAPI } from "scorm-again/cross-frame-api";
import { INIT, READY, type InitMessage } from "./protocol";

declare global {
  interface Window {
    API?: CrossFrameAPI;
  }
}

/** Máy chủ thay giá trị này khi trả tệp. Không hợp lệ thì khung không làm gì. */
function appOrigin(): string | null {
  const value = document.querySelector<HTMLMetaElement>('meta[name="lms-app-origin"]')?.content;
  try {
    return value && new URL(value).origin === value ? value : null;
  } catch {
    return null;
  }
}

function start(parentOrigin: string): void {
  let launched = false;
  // Đăng ký trước CrossFrameAPI để chặn mọi message không đến từ trang LMS.
  window.addEventListener(
    "message",
    (event: MessageEvent) => {
      if (event.source !== window.parent || event.origin !== parentOrigin) {
        event.stopImmediatePropagation();
        return;
      }
      const data = event.data as Partial<InitMessage> | null;
      if (launched || data?.type !== INIT || typeof data.launchUrl !== "string") return;
      const url = new URL(data.launchUrl, window.location.href);
      if (url.origin !== window.location.origin) return;
      launched = true;
      window.API = new CrossFrameAPI(parentOrigin, window.parent, {
        initialValues: data.initialValues ?? {},
        scormVersion: "1.2",
      });
      // CSP không cho kiểu nội tuyến trong HTML, nên đặt bằng CSSOM.
      document.body.style.margin = "0";
      const content = document.createElement("iframe");
      content.title = "Nội dung bài học";
      Object.assign(content.style, {
        position: "fixed",
        inset: "0",
        width: "100%",
        height: "100%",
        border: "0",
      });
      content.src = url.href;
      document.body.append(content);
    },
    true,
  );
  window.parent.postMessage({ type: READY }, parentOrigin);
}

const origin = appOrigin();
if (origin && window.parent !== window) start(origin);
