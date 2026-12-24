/** Đổi qua lại giữa ScormState của API và mô hình dữ liệu SCORM 1.2. */

const STATUSES = ["passed", "completed", "failed", "incomplete", "browsed", "not attempted"] as const;

export type LessonStatus = (typeof STATUSES)[number];

/** Khớp schema `ScormState` trong contracts/api.yaml. */
export interface ScormState {
  sequence: number;
  lessonStatus: LessonStatus;
  lessonLocation: string;
  suspendData: string;
  practiceScore?: number | null;
  totalSeconds: number;
}

/** Giá trị nạp vào API trước khi bài gọi LMSInitialize. */
export function toCmi(state: ScormState | null): Record<string, string> {
  if (!state) return { "cmi.core.entry": "ab-initio" };
  const values: Record<string, string> = {
    "cmi.core.entry": "resume",
    "cmi.core.total_time": toTimespan(state.totalSeconds),
    "cmi.core.lesson_location": state.lessonLocation,
    "cmi.suspend_data": state.suspendData,
  };
  if (state.lessonStatus !== "not attempted") values["cmi.core.lesson_status"] = state.lessonStatus;
  if (state.practiceScore != null) values["cmi.core.score.raw"] = String(state.practiceScore);
  return values;
}

export interface CmiSnapshot {
  lessonStatus: string;
  lessonLocation: string;
  suspendData: string;
  scoreRaw: string;
  /** total_time cũ cộng session_time của phiên này, dạng HHHH:MM:SS. */
  totalTime: string;
}

export function fromCmi(cmi: CmiSnapshot, sequence: number): ScormState {
  const score = cmi.scoreRaw.trim() === "" ? Number.NaN : Number(cmi.scoreRaw);
  return {
    sequence,
    lessonStatus: STATUSES.find((s) => s === cmi.lessonStatus) ?? "incomplete",
    lessonLocation: cmi.lessonLocation.slice(0, 1000),
    suspendData: cmi.suspendData.slice(0, 65536),
    practiceScore: Number.isFinite(score) ? Math.min(100, Math.max(0, score)) : null,
    totalSeconds: toSeconds(cmi.totalTime),
  };
}

function toTimespan(seconds: number): string {
  const s = Math.min(Math.max(0, Math.floor(seconds)), 9999 * 3600 + 3599);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(s / 3600))}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
}

function toSeconds(timespan: string): number {
  const [h = 0, m = 0, s = 0] = timespan.split(":").map(Number);
  const total = Math.floor(h * 3600 + m * 60 + s);
  return Number.isFinite(total) && total > 0 ? total : 0;
}
