import { formatTime, t } from "@/shared/i18n";
import type { Lesson, MyEnrollmentDetail } from "@/shared/lib/types";

export const lessonDone = (l: Lesson) => l.status === "passed" || l.status === "completed";
export const orderedLessons = (d: MyEnrollmentDetail) => [...d.lessons].sort((a, b) => a.position - b.position);
export const isExpired = (expiresAt: string | null) => expiresAt !== null && new Date(expiresAt).getTime() < Date.now();

/** Đã đạt bài thi này. Khi điểm còn giấu tới lúc công bố thì nhìn điều kiện thi của lớp. */
export const examDone = (d: MyEnrollmentDetail, exam: MyEnrollmentDetail["exams"][number]) => {
  if (exam.last?.status !== "graded" || exam.last.score != null) return Boolean(exam.last?.passed);
  const open = d.criteria.filter((c) => c.kind === "exam" && !["met", "exempt"].includes(d.evidence.find((e) => e.criterionId === c.id)?.status ?? "missing"));
  return open.length === 0;
};

export type NextStep = { text: string; action?: { to: string; label: string }; urgent: number };

/** Việc cần làm tiếp của một lớp. `urgent` càng nhỏ càng nên làm trước. */
export function nextStep(d: MyEnrollmentDetail): NextStep {
  const home = `/hoc/${d.enrollmentId}`;
  const title = d.classTitle;
  if (d.released)
    return d.certificateCode
      ? { urgent: 9, text: t("next.cert", { title: d.courseTitle }), action: { to: `/chung-chi/${d.certificateCode}`, label: t("my.cert") } }
      : { urgent: 9, text: t("my.released") };
  if (isExpired(d.expiresAt)) return { urgent: 8, text: t("next.expired", { title }), action: { to: home, label: t("next.expired.go") } };

  const open = d.exams.find((e) => e.openAttemptId);
  if (open)
    return { urgent: 0, text: t("next.resume", { exam: open.title }), action: { to: `/thi/${open.openAttemptId}?ghidanh=${d.enrollmentId}`, label: t("next.resume.go") } };

  // Bài bị trả lại là việc gấp: người chấm đang chờ bản sửa.
  const toAssignment = (id: string) => `${home}/bai-nop/${id}`;
  const returned = d.assignments.find((a) => a.state === "returned" && a.submissionsLeft > 0);
  const draftedAgain = d.assignments.find((a) => a.state === "draft");
  if (returned) return { urgent: 1, text: t("next.returned", { title: returned.title }), action: { to: toAssignment(returned.id), label: t("next.returned.go") } };

  const lessons = orderedLessons(d);
  const index = lessons.findIndex((l) => l.required && !lessonDone(l));
  const lesson = lessons[index];
  if (lesson)
    return { urgent: 2, text: t("next.lesson", { n: index + 1, lesson: lesson.title }), action: { to: `${home}/bai/${lesson.id}`, label: t("next.lesson.go") } };

  const todo = draftedAgain ?? d.assignments.find((a) => a.state === "none" && a.submissionsLeft > 0);
  if (todo) return { urgent: 2, text: t("next.assignment", { title: todo.title }), action: { to: toAssignment(todo.id), label: t("next.assignment.go") } };

  const session = [...d.sessions].sort((a, b) => a.startsAt.localeCompare(b.startsAt)).find((s) => new Date(s.endsAt).getTime() > Date.now());
  if (session) return { urgent: 1, text: t("next.session", { time: formatTime(session.startsAt) }), action: { to: `${home}#lich`, label: t("next.session.go") } };

  const exam = d.exams.find((e) => e.attemptsLeft > 0 && !examDone(d, e) && e.last?.status !== "submitted");
  if (exam) return { urgent: 3, text: t("next.exam", { exam: exam.title }), action: { to: `${home}/thi/${exam.id}`, label: t("next.exam.go") } };
  if (d.exams.some((e) => e.last?.status === "submitted")) return { urgent: 6, text: t("next.grading") };
  return { urgent: 7, text: t("next.wait", { title }), action: { to: home, label: t("next.wait.go") } };
}
