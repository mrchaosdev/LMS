/** Trình chạy SCORM 1.2 phía trang LMS. API thật nằm ở đây, bài chạy trong khung khác origin. */

import { CrossFrameLMS } from "scorm-again/cross-frame-lms";
import { Scorm12API } from "scorm-again/scorm12";
import { contentOrigin, INIT, READY, type InitMessage } from "./protocol";
import { Saver, type SaveFn, type SaveStatus } from "./saver";
import { fromCmi, toCmi, type ScormState } from "./state";

export { contentOrigin };
export type { LessonStatus, ScormState } from "./state";
export type { SaveFn } from "./saver";

export type PlayerStatus = "loading" | "ready" | SaveStatus;

export interface MountOptions {
  iframe: HTMLIFrameElement;
  launchUrl: string;
  contentOrigin: string;
  state: ScormState | null;
  save: SaveFn;
  onStatus: (status: PlayerStatus) => void;
}

export function mountScorm(options: MountOptions): { destroy(): void } {
  const { iframe, onStatus } = options;
  const origin = contentOrigin(options.contentOrigin);
  if (origin === window.location.origin) {
    throw new Error("content origin must differ from the application origin");
  }
  const launchUrl = new URL(options.launchUrl);
  if (launchUrl.origin !== origin) throw new Error("launch url must be on the content origin");

  // logLevel 5: tắt log, để dữ liệu người học không lên console.
  const api = new Scorm12API({ autocommit: false, logLevel: 5 });
  for (const [key, value] of Object.entries(toCmi(options.state))) {
    try {
      api.loadFromFlattenedJSON({ [key]: value });
    } catch {
      // Giá trị đã lưu không hợp chuẩn: bỏ qua riêng giá trị đó, không chặn việc mở bài.
    }
  }

  const saver = new Saver(
    options.state?.sequence ?? 0,
    (sequence) =>
      fromCmi(
        {
          lessonStatus: api.cmi.core.lesson_status,
          lessonLocation: api.cmi.core.lesson_location,
          suspendData: api.cmi.suspend_data,
          scoreRaw: api.cmi.core.score.raw,
          totalTime: api.cmi.getCurrentTotalTime(),
        },
        sequence,
      ),
    options.save,
    onStatus,
  );
  api.on("LMSSetValue.cmi.*", () => saver.touch());
  const closing = () => ["completed", "passed", "failed"].includes(api.cmi.core.lesson_status);
  let closed = closing();
  api.on("LMSCommit", () => {
    saver.touch();
    // Vừa học xong thì lưu ngay, không chờ tới lượt gom.
    if (closing() && !closed) saver.flush();
    closed = closing();
  });
  api.on("LMSFinish", () => {
    saver.touch();
    saver.flush();
  });

  const fromFrame = (event: MessageEvent) => event.source === iframe.contentWindow;
  // Đăng ký trước CrossFrameLMS: thư viện chỉ kiểm origin, nên chặn cửa sổ khác ở đây.
  const onMessage = (event: MessageEvent) => {
    if (event.origin !== origin) return;
    if (!fromFrame(event)) {
      event.stopImmediatePropagation();
      return;
    }
    if ((event.data as { type?: unknown } | null)?.type !== READY) return;
    const init: InitMessage = {
      type: INIT,
      launchUrl: launchUrl.href,
      initialValues: api.getFlattenedCMI(),
    };
    iframe.contentWindow?.postMessage(init, origin);
    onStatus("ready");
  };
  window.addEventListener("message", onMessage, true);
  const bridge = new CrossFrameLMS(api, origin, { rateLimit: 2000 });

  const onPageHide = () => saver.flush(true);
  const onOnline = () => saver.flush();
  window.addEventListener("pagehide", onPageHide);
  window.addEventListener("online", onOnline);

  onStatus("loading");
  iframe.setAttribute("sandbox", "allow-scripts allow-forms allow-same-origin");
  iframe.src = `${origin}/player/frame.html`;

  return {
    destroy() {
      saver.close();
      window.removeEventListener("message", onMessage, true);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("online", onOnline);
      bridge.destroy();
      iframe.removeAttribute("src");
    },
  };
}
