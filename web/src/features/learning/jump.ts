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

/**
 * Chỗ người học đang ở: video vừa phát mà còn thấy trên màn hình thì lấy đúng giây của nó, dù phía trên còn chữ.
 * Không có thì lấy khối đầu tiên còn thấy dưới mép trên.
 */
export function hereNow(): { blockId: string | null; atSeconds: number | null } {
  const blocks = [...document.querySelectorAll<HTMLElement>("[id^='khoi-']")];
  const idOf = (b: HTMLElement | undefined) => b?.id.slice("khoi-".length) ?? null;
  for (const block of blocks) {
    const video = block.querySelector("video");
    const box = video?.getBoundingClientRect();
    if (video && box && video.played.length > 0 && box.bottom > 120 && box.top < window.innerHeight) return { blockId: idOf(block), atSeconds: Math.floor(video.currentTime) };
  }
  return { blockId: idOf(blocks.find((b) => b.getBoundingClientRect().bottom > 120)), atSeconds: null };
}
