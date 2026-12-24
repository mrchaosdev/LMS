// Bài nộp, yêu cầu: kiểu lấy đúng từ contracts/api.yaml.
import type { RichDoc } from "@/shared/lesson/types";
import type { EvidenceEntry } from "./types";

export type RubricItem = { id: string; label: string; maxPoints: number; hint: string };
export type SubmissionState = "draft" | "submitted" | "graded" | "returned";
export type SubmissionFile = { id: string; fileName: string; mime: string; bytes: number; url: string };
export type Scores = Record<string, number>;
export type Submission = {
  id: string; number: number; state: SubmissionState; rowVersion: number; body: string; files: SubmissionFile[];
  submittedAt: string | null; late: boolean; scores: Scores | null; points: number | null; maxPoints: number; passed: boolean | null;
  feedback: string; gradedAt: string | null; peerComments: { scores: Scores; comment: string }[]; canAppeal: boolean;
};
export type MyAssignment = {
  id: string; title: string; instructions: RichDoc; template: Omit<SubmissionFile, "id"> | null; rubric: RubricItem[]; passPercent: number;
  dueAt: string | null; submissionsLeft: number; canStart: boolean; peerReviews: number; submissions: Submission[];
};
export type AssignmentState = "none" | "draft" | "submitted" | "returned" | "passed" | "failed";
export type MarkInput = { scores: Scores; comment: string };
export type SubmissionRow = {
  id: string; assignmentTitle: string; fullName: string; number: number; state: Exclude<SubmissionState, "draft">; submittedAt: string;
  late: boolean; points: number | null; maxPoints: number; passed: boolean | null;
};
export type SubmissionDetail = Submission & {
  classId: string; fullName: string; assignmentTitle: string; instructions: RichDoc; rubric: RubricItem[]; passPercent: number;
  gradedBy: string | null; draft: MarkInput | null; canGrade: boolean;
  previous: { id: string; number: number; state: SubmissionState; points: number | null; feedback: string }[];
};
export type PeerReview = {
  submissionId: string; assignmentTitle: string; instructions: RichDoc; rubric: RubricItem[]; body: string; files: SubmissionFile[];
  scores: Scores; comment: string; done: boolean;
};

export const REQUEST_KINDS = ["exam", "assignment", "criterion", "extension", "makeup", "certificate_name"] as const;
export type RequestKind = (typeof REQUEST_KINDS)[number];
export const REQUEST_STATES = ["open", "accepted", "rejected", "cancelled"] as const;
export type RequestState = (typeof REQUEST_STATES)[number];
export type LearnerRequest = {
  id: string; kind: RequestKind; enrollmentId: string; classTitle: string; subject: string; reason: string; wantedName: string | null;
  state: RequestState; dueAt: string; response: string; handledAt: string | null; createdAt: string;
};
export type RequestRow = LearnerRequest & { classId: string; fullName: string; overdue: boolean };
export type AttemptQuestion = {
  questionId: string; position: number; kind: "single" | "multiple" | "written"; prompt: { text?: string };
  options: { id: string; text: string }[]; answer: string[]; correct: string[]; points: number; maxPoints: number;
};
export type RequestDetail = RequestRow & {
  email: string; canDecide: boolean; released: boolean; handledBy: string | null;
  attempt: { score: number; maxScore: number; passPercent: number; questions: AttemptQuestion[] } | null;
  submission: SubmissionDetail | null; evidence: EvidenceEntry[]; expiresAt: string | null;
  change: { oldPoints: number; newPoints: number; oldPassed: boolean; newPassed: boolean } | null;
};

export type CourseOption = { id: string; code: string; title: string };
export type PathSummary = { id: string; code: string; title: string; courses: number; learners: number; retired: boolean };
export type PathCourse = { courseId: string; code: string; title: string; required: boolean };
export type PathDetail = Omit<PathSummary, "courses"> & { rowVersion: number; summary: string; courses: PathCourse[]; canEdit: boolean };
export type PathLearner = { userId: string; fullName: string; email: string; dueOn: string | null; done: number; total: number; state: "behind" | "active" | "done"; assignedAt: string };
