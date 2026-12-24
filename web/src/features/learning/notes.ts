import { clock } from "@/shared/lesson/video/ranges";
import { t } from "@/shared/i18n";

export type Note = {
  id: string; enrollmentId: string | null; lessonId: string; lessonTitle: string; courseTitle: string;
  blockId: string | null; atSeconds: number | null; body: string; fromVersion: number | null; createdAt: string; updatedAt: string;
  /** Chưa có trong hợp đồng; có thì trang ghi chú lọc được theo khóa. */
  courseId?: string;
};

export const noteKind = (n: Pick<Note, "body" | "atSeconds">) => (n.body.trim() ? null : t("notes.bookmark"));
export const notePlace = (n: Pick<Note, "atSeconds" | "blockId">) =>
  n.atSeconds !== null ? t("notes.atVideo", { time: clock(n.atSeconds) }) : n.blockId ? t("notes.atBlock") : t("notes.atLesson");
