import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Range, VideoProgress } from "../types";
import { merge } from "./ranges";

type Save = (position: number, ranges: Range[], keepalive: boolean) => Promise<VideoProgress>;

const EVERY = 10_000;
const rounded = (ranges: Range[]) => merge(ranges.map(([a, b]): Range => [Math.floor(a), Math.round(b)]));

/**
 * Ghi các đoạn đã xem thật (không tính phần tua qua) và gửi lên: 10 giây một lần, khi dừng,
 * khi ẩn hoặc rời trang. Gửi hỏng thì giữ lại, lần sau gửi cùng; máy chủ hợp đoạn nên gửi lại an toàn.
 */
export function useWatch(video: RefObject<HTMLVideoElement | null>, progress: VideoProgress | undefined, save: Save | undefined) {
  const pending = useRef<Range[]>([]);
  const open = useRef<Range | null>(null);
  const sentAt = useRef(0);
  const [server, setServer] = useState<Range[]>(progress?.ranges ?? []);
  const [local, setLocal] = useState<Range[]>([]);
  const [failed, setFailed] = useState(false);
  // Lúc gỡ trình phát thì thẻ video đã rời ref, nên nhớ riêng giây cuối.
  const last = useRef(progress?.positionSeconds ?? 0);
  const saver = useRef(save);
  saver.current = save;

  const flush = useCallback((keepalive = false) => {
    if (video.current) last.current = video.current.currentTime;
    if (open.current) {
      pending.current.push(open.current);
      open.current = [open.current[1], open.current[1]];
    }
    const ranges = rounded(pending.current).slice(0, 50);
    const send = saver.current;
    if (!send || (ranges.length === 0 && last.current === 0)) return;
    pending.current = [];
    sentAt.current = Date.now();
    send(Math.floor(last.current), ranges, keepalive).then(
      (saved) => {
        setFailed(false);
        setServer(saved.ranges);
        setLocal([...pending.current]);
      },
      () => {
        pending.current = [...ranges, ...pending.current];
        setFailed(true);
      },
    );
  }, [video]);

  /** Gọi ở mỗi `timeupdate`. Bước nhảy lớn là tua: đóng đoạn cũ, mở đoạn mới. */
  const tick = useCallback(() => {
    const here = video.current;
    if (!here || here.paused || here.seeking) return;
    const at = here.currentTime;
    last.current = at;
    const run = open.current;
    if (run && at >= run[1] && at - run[1] < 2.5) run[1] = at;
    else {
      if (run) pending.current.push(run);
      open.current = [at, at];
    }
    setLocal([...pending.current, ...(open.current ? [[...open.current] as Range] : [])]);
    if (!sentAt.current) sentAt.current = Date.now();
    else if (Date.now() - sentAt.current >= EVERY) flush();
  }, [video, flush]);

  const stop = useCallback(() => {
    flush();
    open.current = null;
  }, [flush]);

  useEffect(() => {
    const leave = () => flush(true);
    const hide = () => document.visibilityState === "hidden" && flush(true);
    window.addEventListener("pagehide", leave);
    window.addEventListener("online", leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("online", leave);
      document.removeEventListener("visibilitychange", hide);
      // Sang bài khác: gửi nốt đoạn đang xem.
      if (open.current || pending.current.length) flush(true);
      open.current = null;
    };
  }, [flush]);

  return { seen: merge([...server, ...local]), tick, stop, failed };
}
