import type { Block, LessonAsset } from "@/shared/lesson/types";

export type VersionStatus = "draft" | "in_review" | "published" | "archived";
export type VersionSummary = {
  id: string; number: number; status: VersionStatus; changes: string; lessons: number; runningClasses: number;
  createdAt: string; publishedAt: string | null; publishedBy: string | null;
};
export type Workspace = {
  id: string; code: string; title: string; slug: string | null; listed: boolean;
  owner: { fullName: string; email: string } | null; openVersionId: string | null; versions: VersionSummary[];
};
export type OutlineLesson = { id: string; title: string; scorm: boolean; required: boolean; minutes: number | null; blocks: number };
export type Chapter = { title: string; lessons: OutlineLesson[] };
export type Version = {
  id: string; number: number; status: VersionStatus; rowVersion: number; changes: string;
  course: { id: string; code: string; title: string }; chapters: Chapter[]; openComments: number;
  exams: ExamSummary[]; criteria: Criterion[];
  submittedBy: string | null; submittedAt: string | null; basedOn: number | null;
  can: { edit: boolean; submit: boolean; withdraw: boolean; review: boolean; archive: boolean };
};
export type ExamSummary = { id: string; title: string; questions: number; points: number; durationMinutes: number; passPercent: number; maxAttempts: number };
export type CriterionKind = "lessons" | "attendance" | "practical" | "exam" | "manual";
export type Criterion = { id?: string; label: string; kind: CriterionKind; required: boolean; minPercent: number | null; examId: string | null };
export type QuestionInput = {
  kind: "single" | "multiple" | "written"; topic: string; difficulty: number; text: string;
  options: { id: string; text: string }[]; answer: string[]; explanation: string;
};
export type BankQuestion = QuestionInput & { id: string; rowVersion: number; retired: boolean; locked: boolean; usedIn: number; createdAt: string };
export type ExamDraft = {
  id: string; versionId: string; rowVersion: number; title: string; durationMinutes: number; passPercent: number; maxAttempts: number;
  questions: (BankQuestion & { points: number })[];
};
export type Change = { change: "added" | "removed" | "changed" | "moved"; title: string; before: string | null; id: string | null; fields: string[] };
export type VersionChanges = { basedOn: number | null; lessons: Change[]; exams: Change[]; criteria: Change[] };
export type ReviewItem = {
  versionId: string; number: number; courseCode: string; courseTitle: string; changes: string; submittedBy: string; submittedAt: string; openComments: number;
};
export type Asset = LessonAsset & { usedIn: number; createdAt: string; uploadedBy: string };
export type ScormRef = { packageId: string; title: string; previewUrl: string };
export type LessonDraft = {
  id: string; versionId: string; rowVersion: number; chapter: string; title: string; required: boolean; minutes: number | null;
  blocks: Block[] | null; scorm: ScormRef | null; assets: Asset[];
};
export type ReviewComment = {
  id: string; body: string; author: string; createdAt: string; lessonId: string | null; lessonTitle: string | null;
  resolvedAt: string | null; resolvedBy: string | null;
};
export type Problem = { code: string; lessonId: string | null; blockId: string | null; examId: string | null };

export const versionKey = (id: string) => ["version", id] as const;
export const workspaceKey = (id: string) => ["workspace", id] as const;
export const commentsKey = (versionId: string) => ["comments", versionId] as const;
