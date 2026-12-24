import type { CriterionKind } from "@/shared/lib/types";

// Kiểu lấy đúng từ contracts/api.yaml, nhóm /catalog.
export const FIELDS = ["quality", "environment", "safety", "energy", "infosec", "food", "automotive"] as const;
export const LEVELS = ["foundation", "practitioner", "lead"] as const;
export const MODES = ["scheduled", "self_paced"] as const;
export const SORTS = ["popular", "soonest", "newest", "price"] as const;
export type CourseField = (typeof FIELDS)[number];
export type CourseLevel = (typeof LEVELS)[number];
export type Mode = (typeof MODES)[number];

export type CatalogClass = {
  classId: string; courseSlug: string; courseTitle: string; field: CourseField; kind: Mode;
  startsOn: string; endsOn: string; venue: string | null; seats: "open" | "few" | "full";
};
export type CourseCardData = {
  slug: string; code: string; title: string; summary: string; field: CourseField; level: CourseLevel;
  hours: number; lessons: number; modes: Mode[]; learners: number; priceVnd: number | null; next: CatalogClass | null;
};
export type CourseDetail = CourseCardData & {
  outcomes: string[]; audience: string[]; prerequisites: string[];
  chapters: { title: string; lessons: { title: string; minutes: number | null; required: boolean }[] }[];
  requirements: { label: string; kind: CriterionKind }[];
  exam: { durationMinutes: number; passPercent: number; maxAttempts: number } | null;
  validityMonths: number | null;
  instructors: { fullName: string; headline: string; bio: string }[];
  classes: CatalogClass[];
  related: CourseCardData[];
};
