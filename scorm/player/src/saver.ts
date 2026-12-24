/** Gom các lần lưu, thử lại khi mất mạng, ngừng ghi khi bài được mở ở nơi khác. */

import type { ScormState } from "./state";

export type SaveFn = (
  state: ScormState,
  options: { keepalive: boolean },
) => Promise<{ accepted: boolean; sequence: number }>;

export type SaveStatus = "saving" | "saved" | "retrying" | "elsewhere";

const INTERVAL_MS = 5000;
/** Trình duyệt giới hạn khoảng 64 KB cho yêu cầu keepalive. */
const KEEPALIVE_LIMIT = 60_000;
const RETRIES_AFTER_CLOSE = 5;

export class Saver {
  private sequence: number;
  private dirty = false;
  private stopped = false;
  private closed = false;
  private retries = 0;
  private lastSend = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    sequence: number,
    private readonly snapshot: (sequence: number) => ScormState,
    private readonly save: SaveFn,
    private readonly onStatus: (status: SaveStatus) => void,
  ) {
    this.sequence = sequence;
  }

  /** Đánh dấu có thay đổi; lưu tối đa một lần mỗi 5 giây. */
  touch(): void {
    if (this.stopped || this.closed) return;
    this.dirty = true;
    this.schedule(Math.max(0, this.lastSend + INTERVAL_MS - Date.now()));
  }

  /** Lưu ngay nếu còn thay đổi chưa gửi. */
  flush(keepalive = false): void {
    if (this.stopped || !this.dirty) return;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.dirty = false;
    this.lastSend = Date.now();
    const state = this.snapshot(++this.sequence);
    const size = new TextEncoder().encode(JSON.stringify(state)).length;
    this.onStatus("saving");
    this.save(state, { keepalive: keepalive && size <= KEEPALIVE_LIMIT }).then(
      ({ accepted }) => this.settle(state.sequence, accepted),
      () => this.fail(state.sequence),
    );
  }

  /** Lần gửi cuối; chỉ thử lại thêm vài lần sau đó. */
  close(): void {
    this.flush(true);
    this.closed = true;
  }

  private schedule(delay: number): void {
    this.timer ??= setTimeout(() => {
      this.timer = undefined;
      this.flush();
    }, delay);
  }

  private settle(sent: number, accepted: boolean): void {
    // Bản cũ hơn đến sau bản mới bị từ chối là bình thường, không phải mở ở nơi khác.
    if (sent !== this.sequence || this.stopped) return;
    if (accepted) {
      this.retries = 0;
      this.onStatus("saved");
      return;
    }
    this.stopped = true;
    clearTimeout(this.timer);
    this.onStatus("elsewhere");
  }

  private fail(sent: number): void {
    if (sent !== this.sequence || this.stopped) return;
    if (this.closed && ++this.retries > RETRIES_AFTER_CLOSE) return;
    this.dirty = true;
    this.onStatus("retrying");
    this.schedule(INTERVAL_MS);
  }
}
