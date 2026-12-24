export const FIELDS = ["quality", "environment", "safety", "energy", "infosec", "food", "automotive"] as const;
export const LEVELS = ["foundation", "practitioner", "lead"] as const;
export type CourseRow = {
  id: string; code: string; title: string; slug: string | null; field: string | null; level: string | null; listed: boolean;
  publishedVersion: number | null; runningClasses: number; learners: number;
};
export type Listing = {
  id: string; code: string; version: number; listed: boolean; title: string; slug: string | null; field: string | null; level: string | null;
  summary: string; outcomes: string[]; audience: string[]; prerequisites: string[]; hours: number | null; priceVnd: number | null; validityMonths: number | null;
};
