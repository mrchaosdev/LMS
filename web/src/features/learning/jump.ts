import { SEEK, type SeekDetail } from "@/shared/lesson/video/VideoPlayer";

/** Đưa người học tới đúng khối, đúng giây video hoặc đúng câu hỏi chen giữa. */
export function jumpTo(blockId: string | null, at: number | null, cue?: string) {
  const block = blockId ? document.getElementById(`khoi-${blockId}`) : null;
  const player = block?.querySelector<HTMLElement>("[data-player]") ?? (at === null ? null : document.querySelector<HTMLElement>("[data-player]"));
  if (player && at !== null) {
    player.dispatchEvent(new CustomEvent<SeekDetail>(SEEK, { detail: cue ? { at, cue } : { at } }));
    return;
  }
  if (!block) return;
  block.scrollIntoView({ block: "start" });
  const target = block.querySelector<HTMLElement>("input:not(:disabled)") ?? block;
  if (target === block) block.tabIndex = -1;
  target.focus({ preventScroll: true });
}

/** Khối đầu tiên còn thấy dưới mép trên màn hình, và giây video nếu khối đó là video đang xem. */
export function hereNow(): { blockId: string | null; atSeconds: number | null } {
  const block = [...document.querySelectorAll<HTMLElement>("[id^='khoi-']")].find((b) => b.getBoundingClientRect().bottom > 120);
  const video = block?.querySelector("video");
  return { blockId: block?.id.slice("khoi-".length) ?? null, atSeconds: video && video.currentTime > 0 ? Math.floor(video.currentTime) : null };
}
