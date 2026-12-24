import { ApiError, NetworkError } from "@/shared/lib/api";

const temporary = (e: unknown) => e instanceof NetworkError || (e instanceof ApiError && (e.status >= 500 || e.status === 429));

const pause = (signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener("online", done);
      resolve();
    };
    const timer = setTimeout(done, 4000);
    window.addEventListener("online", done);
    signal.addEventListener("abort", done);
  });

/** Mất mạng hay máy chủ bận thì chờ rồi gửi lại, tới khi được hoặc rời bài. Lỗi khác trả ngay. */
export async function patient<T>(run: () => Promise<T>, signal: AbortSignal, waiting: (held: boolean) => void): Promise<T> {
  for (;;) {
    try {
      const result = await run();
      waiting(false);
      return result;
    } catch (error) {
      if (!temporary(error) || signal.aborted) throw error;
      waiting(true);
      await pause(signal);
      if (signal.aborted) throw error;
    }
  }
}
