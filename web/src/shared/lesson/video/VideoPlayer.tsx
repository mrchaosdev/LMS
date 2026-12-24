import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { t } from "@/shared/i18n";
import { Button } from "@/shared/ui/Button";
import { CueQuestion } from "../Questions";
import type { AnswerBlock, BlockResult, SaveProgress, VideoBlock, VideoCue, VideoProgress } from "../types";
import { Controls, SPEEDS } from "./Controls";
import { clock, total, unseen } from "./ranges";
import { Transcript } from "./Transcript";
import { useWatch } from "./useWatch";

type Props = {
  block: VideoBlock;
  src: string;
  fileName: string;
  captions: string | undefined;
  progress: VideoProgress | undefined;
  onProgress: SaveProgress | undefined;
  answers: Record<string, BlockResult> | undefined;
  onAnswer: AnswerBlock;
};

/** Sự kiện nhảy tới giây hoặc câu hỏi, do ghi chú và danh sách việc còn thiếu gửi vào trình phát. */
export const SEEK = "lms:seek";
export type SeekDetail = { at: number; cue?: string };

export function VideoPlayer({ block, src, fileName, captions, progress, onProgress, answers, onAnswer }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const help = useId();
  const cues = block.data.cues ?? [];
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(progress?.positionSeconds ?? 0);
  const [duration, setDuration] = useState(block.data.durationSeconds ?? 0);
  const [speed, setSpeed] = useState(1);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [showCaptions, setShowCaptions] = useState(true);
  const [cue, setCue] = useState<VideoCue | null>(null);
  const [answered, setAnswered] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const last = useRef(at);
  // Bị nhảy tới một giây khi tệp chưa sẵn: nhớ lại, đừng để chỗ xem dở đè lên.
  const wanted = useRef<number | null>(null);
  const save = onProgress ? (position: number, ranges: [number, number][], keepalive: boolean) => onProgress(block.id, position, ranges, keepalive) : undefined;
  const { seen, tick, stop, failed } = useWatch(video, progress, save);
  const seenNow = useRef(seen);
  seenNow.current = seen;

  const seek = useCallback((seconds: number) => {
    const v = video.current;
    if (!v) return;
    const to = Math.max(0, Math.min(seconds, v.duration || seconds));
    // Tua qua phần chưa xem vẫn được, nhưng phải nói là chưa tính.
    setSkipped(to > v.currentTime + 3 && unseen(seenNow.current, v.currentTime, to) > 3);
    last.current = to;
    if (v.readyState === 0) wanted.current = to;
    else v.currentTime = to;
    setAt(to);
  }, []);

  const ask = useCallback((found: VideoCue) => {
    video.current?.pause();
    setCue(found);
    setAnswered(false);
  }, []);

  useEffect(() => {
    const node = root.current;
    const jump = (e: Event) => {
      const { at: to, cue: id } = (e as CustomEvent<SeekDetail>).detail;
      seek(to);
      const found = cues.find((c) => c.id === id);
      if (found) ask(found);
      else node?.focus({ preventScroll: true });
      node?.scrollIntoView({ block: "center" });
    };
    node?.addEventListener(SEEK, jump);
    return () => node?.removeEventListener(SEEK, jump);
  }, [cues, seek, ask]);

  const onTime = () => {
    const v = video.current;
    if (!v || v.seeking) return;
    const now = v.currentTime;
    // Chỉ dừng khi phát qua đúng giây, không dừng khi tua qua: câu đó nằm lại trong danh sách việc còn thiếu.
    const due = !v.paused && !cue ? cues.find((c) => !answers?.[c.id] && c.at >= last.current && c.at <= now && now - last.current < 2.5) : undefined;
    tick();
    last.current = now;
    setAt(now);
    if (due) {
      v.currentTime = due.at;
      ask(due);
    }
  };
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) {
      setCue(null);
      void v.play();
    } else v.pause();
  };
  const full = () => (document.fullscreenElement ? void document.exitFullscreen() : void root.current?.requestFullscreen());
  const pip = () => (document.pictureInPictureElement ? void document.exitPictureInPicture() : void video.current?.requestPictureInPicture());
  const setCaptions = (on: boolean) => {
    setShowCaptions(on);
    const track = video.current?.textTracks[0];
    if (track) track.mode = on ? "showing" : "hidden";
  };
  const changeSpeed = (s: number) => {
    setSpeed(s);
    if (video.current) video.current.playbackRate = s;
  };
  const changeVolume = (n: number) => {
    const v = video.current;
    if (!v) return;
    v.volume = Math.max(0, Math.min(1, n));
    v.muted = false;
  };

  // Phím tắt chỉ chạy khi tiêu điểm ở chính trình phát, không đè phím của trình đọc màn hình ở chỗ khác.
  const onKey = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target !== root.current && e.target !== video.current) return;
    const step = SPEEDS.indexOf(speed);
    const keys: Record<string, () => void> = {
      " ": toggle,
      k: toggle,
      ArrowLeft: () => seek(at - 5),
      ArrowRight: () => seek(at + 5),
      ArrowUp: () => changeVolume(volume + 0.1),
      ArrowDown: () => changeVolume(volume - 0.1),
      m: () => video.current && (video.current.muted = !video.current.muted),
      c: () => captions && setCaptions(!showCaptions),
      f: full,
      p: pip,
      "<": () => changeSpeed(SPEEDS[Math.max(0, step - 1)]!),
      ">": () => changeSpeed(SPEEDS[Math.min(SPEEDS.length - 1, step + 1)]!),
    };
    const run = keys[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  };

  const name = block.data.title || fileName;
  const percent = duration ? Math.min(100, Math.floor((total(seen) / duration) * 100)) : 0;
  const need = block.data.minPercent;
  const waiting = cues.filter((c) => !answers?.[c.id]);

  return (
    <div className="grid min-w-0 gap-2">
      {block.data.title && <h3 className="break-words">{block.data.title}</h3>}
      <div ref={root} data-player tabIndex={0} role="group" aria-label={t("player.label", { name })} aria-describedby={help} onKeyDown={onKey} className="grid min-w-0 overflow-hidden rounded-field border border-control bg-paper">
        {/* Máy chủ tệp cho phép CORS đúng origin, nhờ đó phụ đề khác origin chạy được. */}
        <video
          ref={video}
          preload="metadata"
          playsInline
          crossOrigin="anonymous"
          src={src}
          aria-label={name}
          className="day aspect-video max-h-[70dvh] w-full bg-ink"
          onClick={toggle}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration)) setDuration(v.duration);
            // Mở lại đúng giây đã xem tới, trừ khi đã gần hết.
            const from = wanted.current ?? progress?.positionSeconds ?? 0;
            if (from > 0 && (wanted.current !== null || !Number.isFinite(v.duration) || from < v.duration - 5)) v.currentTime = from;
            last.current = v.currentTime;
          }}
          onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)}
          onTimeUpdate={onTime}
          onSeeked={(e) => {
            last.current = e.currentTarget.currentTime;
            setAt(e.currentTarget.currentTime);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => {
            setPlaying(false);
            stop();
          }}
          onVolumeChange={(e) => {
            setMuted(e.currentTarget.muted);
            setVolume(e.currentTarget.volume);
          }}
        >
          {captions && <track kind="captions" src={captions} srcLang="vi" label={t("lessonView.captions")} default />}
        </video>
        <Controls
          playing={playing}
          at={at}
          duration={duration}
          seen={seen}
          speed={speed}
          muted={muted}
          volume={volume}
          captions={captions ? showCaptions : null}
          pip={document.pictureInPictureEnabled === true}
          onToggle={toggle}
          onSeek={seek}
          onSpeed={changeSpeed}
          onMute={() => video.current && (video.current.muted = !video.current.muted)}
          onVolume={changeVolume}
          onCaptions={() => setCaptions(!showCaptions)}
          onPip={pip}
          onFull={full}
        />
        {cue && (
          <div className="grid gap-3 overflow-y-auto border-t-6 border-signal bg-paper p-3" aria-live="polite">
            <p className="text-table font-semibold">{t("player.cueAt", { time: clock(cue.at) })}</p>
            <CueQuestion key={cue.id} cue={cue} result={answers?.[cue.id]} onAnswer={onAnswer} onDone={() => setAnswered(true)} />
            <Button
              className="justify-self-start"
              onClick={() => {
                setCue(null);
                last.current = cue.at + 0.01;
                void video.current?.play();
                root.current?.focus();
              }}
            >
              {t(answered || answers?.[cue.id] ? "player.resume" : "player.later")}
            </Button>
          </div>
        )}
      </div>
      <p id={help} className="sr-only">
        {t("player.keys")}
      </p>
      {onProgress && (
        <p className="text-table">
          {need ? t("player.watchedNeed", { percent, need }) : t("player.watched", { percent })}
        </p>
      )}
      <div role="status" className="grid gap-1">
        {skipped && onProgress && <p className="border-l-8 border-signal pl-3 text-table font-semibold">{t("player.skipped")}</p>}
        {failed && <p className="border-l-8 border-signal pl-3 text-table font-semibold">{t("player.unsaved")}</p>}
      </div>
      {!onProgress && waiting.length > 0 && <p className="text-table text-muted">{t("player.cues", { n: cues.length })}</p>}
      <Transcript captions={captions} plain={block.data.transcript} at={at} onSeek={seek} />
    </div>
  );
}
