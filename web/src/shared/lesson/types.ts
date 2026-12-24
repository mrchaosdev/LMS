// Khối bài học theo contracts/api.yaml. Trường đáp án để tùy chọn vì người học nhận bản đã bỏ chúng.

export type Mark = { type: "bold" | "italic" | "underline" | "link"; attrs?: { href?: string } };
export type RichNode = { type: string; attrs?: { level?: number; href?: string }; content?: RichNode[]; marks?: Mark[]; text?: string };
export type RichDoc = { type: "doc"; content?: RichNode[] };

export type QuizOption = { id: string; text: string; correct?: boolean };
export type Choice = { id: string; text: string; feedback?: string; best?: boolean };

export type TextBlock = { id: string; type: "text"; data: { doc: RichDoc } };
export type ImageBlock = { id: string; type: "image"; data: { assetId: string | null; alt: string; decorative?: boolean; caption: string } };
export type VideoCue = { id: string; at: number; prompt: string; multiple: boolean; options: QuizOption[]; explanation?: string };
export type VideoBlock = {
  id: string;
  type: "video";
  data: { assetId: string | null; title: string; captionsId: string | null; transcript: string; durationSeconds?: number | null; minPercent?: number | null; cues?: VideoCue[] };
};
/** Các đoạn là [từ, đến) tính bằng giây. */
export type Range = [number, number];
export type VideoProgress = { positionSeconds: number; watchedSeconds: number; ranges: Range[]; done: boolean };
export type SaveProgress = (blockId: string, position: number, ranges: Range[], keepalive: boolean) => Promise<VideoProgress>;
export type FileBlock = { id: string; type: "file"; data: { assetId: string | null; label: string } };
export type QuizBlock = { id: string; type: "quiz"; data: { prompt: string; multiple: boolean; options: QuizOption[]; explanation?: string; mustPass: boolean } };
export type ScenarioBlock = { id: string; type: "scenario"; data: { situation: string; question: string; choices: Choice[] } };
export type Block = TextBlock | ImageBlock | VideoBlock | FileBlock | QuizBlock | ScenarioBlock;
export type BlockType = Block["type"];

export type LessonAsset = { id: string; kind: "image" | "video" | "document" | "captions"; fileName: string; mime: string; bytes: number; url: string };
export type BlockResult = { choice: string[]; correct: boolean; tries: number; explanation: string | null; feedback: string | null };
/** Nơi dùng quyết định ai chấm: bản xem trước chấm tại chỗ, người học thật gọi máy chủ. */
export type AnswerBlock = (blockId: string, choice: string[]) => Promise<BlockResult>;
