import { Captions, CaptionsOff, Maximize, Pause, PictureInPicture2, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { t } from "@/shared/i18n";
import type { Range } from "../types";
import { clock } from "./ranges";

const BUTTON = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-field px-2 hover:bg-selected aria-pressed:bg-selected";
export const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

type Props = {
  playing: boolean;
  at: number;
  duration: number;
  seen: Range[];
  speed: number;
  muted: boolean;
  volume: number;
  captions: boolean | null;
  pip: boolean;
  onToggle: () => void;
  onSeek: (seconds: number) => void;
  onSpeed: (speed: number) => void;
  onMute: () => void;
  onVolume: (volume: number) => void;
  onCaptions: () => void;
  onPip: () => void;
  onFull: () => void;
};

export function Controls(p: Props) {
  const Icon = p.playing ? Pause : Play;
  const Sound = p.muted || p.volume === 0 ? VolumeX : Volume2;
  const length = p.duration || 1;
  return (
    <div className="grid gap-1 bg-paper px-1 pb-1 text-body">
      <div className="grid">
        <input
          type="range"
          className="min-h-11 w-full accent-brand"
          min={0}
          max={Math.floor(length)}
          step={1}
          value={Math.min(Math.floor(p.at), Math.floor(length))}
          aria-label={t("player.seek")}
          aria-valuetext={t("player.of", { at: clock(p.at), total: clock(p.duration) })}
          onChange={(e) => p.onSeek(Number(e.target.value))}
        />
        {/* Phần đã xem thật, để thấy chỗ nào còn thiếu. */}
        <svg viewBox={`0 0 ${length} 1`} preserveAspectRatio="none" className="-mt-2 h-1.5 w-full" aria-hidden="true">
          <rect className="fill-line" width={length} height="1" />
          {p.seen.map(([a, b]) => (
            <rect key={a} className="fill-brand" x={a} width={b - a} height="1" />
          ))}
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-x-1">
        <button type="button" className={BUTTON} aria-label={t(p.playing ? "player.pause" : "player.play")} onClick={p.onToggle}>
          <Icon className="size-6" aria-hidden="true" />
        </button>
        <button type="button" className={BUTTON} aria-label={t("player.back10")} onClick={() => p.onSeek(p.at - 10)}>
          <RotateCcw className="size-5" aria-hidden="true" />
        </button>
        <button type="button" className={BUTTON} aria-label={t("player.forward10")} onClick={() => p.onSeek(p.at + 10)}>
          <RotateCw className="size-5" aria-hidden="true" />
        </button>
        <span className="mr-auto px-1 text-table tabular-nums">
          {clock(p.at)} / {clock(p.duration)}
        </span>
        <button type="button" className={BUTTON} aria-pressed={p.muted} aria-label={t("player.mute")} onClick={p.onMute}>
          <Sound className="size-5" aria-hidden="true" />
        </button>
        <input type="range" className="min-h-11 w-20 accent-brand max-sm:hidden" min={0} max={1} step={0.05} value={p.muted ? 0 : p.volume} aria-label={t("player.volume")} onChange={(e) => p.onVolume(Number(e.target.value))} />
        <select className="min-h-11 rounded-field border border-control bg-paper px-1 text-table text-ink" aria-label={t("player.speed")} value={p.speed} onChange={(e) => p.onSpeed(Number(e.target.value))}>
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s}x
            </option>
          ))}
        </select>
        {p.captions !== null && (
          <button type="button" className={BUTTON} aria-pressed={p.captions} aria-label={t("lessonView.captions")} onClick={p.onCaptions}>
            {p.captions ? <Captions className="size-5" aria-hidden="true" /> : <CaptionsOff className="size-5" aria-hidden="true" />}
          </button>
        )}
        {p.pip && (
          <button type="button" className={BUTTON} aria-label={t("player.pip")} onClick={p.onPip}>
            <PictureInPicture2 className="size-5" aria-hidden="true" />
          </button>
        )}
        <button type="button" className={BUTTON} aria-label={t("player.full")} onClick={p.onFull}>
          <Maximize className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
