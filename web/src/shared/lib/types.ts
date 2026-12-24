// Kiểu lấy đúng từ contracts/api.yaml.
import type { AssignmentState } from "./work";
export type Role = "learner" | "instructor" | "coordinator" | "course_owner" | "employer" | "finance" | "admin";
export type RoleGrant = { role: Role; organizationId?: string | null };
export type Me = { id: string; email: string; fullName: string; roles: RoleGrant[]; next: "done" | "mfa" | "mfa_setup" };
export type AdminUser = { id: string; email: string; fullName: string; roles: RoleGrant[]; mfaEnabled: boolean; disabled: boolean };
export type AuditEntry = { id: number; at: string; actorName: string | null; action: string; entity: string; entityId: string; detail: Record<string, unknown> };
export type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
export type ProblemCode =
  | "unauthenticated" | "forbidden" | "not_found" | "invalid" | "attempt_closed" | "deadline_passed" | "no_attempts_left"
  | "package_rejected" | "bad_credentials" | "mfa_required" | "rate_limited" | "class_full" | "already_released"
  | "enrollment_expired" | "not_enough_seats" | "order_closed" | "seat_in_use" | "file_rejected" | "class_cancelled" | "version_locked" | "version_incomplete" | "question_locked" | "requirements_missing" | "submission_closed" | "in_use" | "conflict" | "unavailable" | "internal";

export type CriterionKind = "lessons" | "attendance" | "practical" | "exam" | "assignment" | "manual";
export type EvidenceStatus = "met" | "missing" | "failed" | "exempt";
export type LessonStatus = "passed" | "completed" | "failed" | "incomplete" | "browsed" | "not attempted";
export type ClassKind = "scheduled" | "self_paced";
export type StaffRole = "instructor" | "coordinator";
export type CourseVersion = { id: string; courseCode: string; courseTitle: string; number: number };
export type ClassCounts = { enrolled: number; ready: number; held: number; released: number; reserved: number };
export type ClassSummary = {
  id: string; code: string; title: string; kind: ClassKind; accessDays: number | null; courseTitle: string;
  versionId: string; courseId: string; startsOn: string; endsOn: string; capacity: number; myRoles: StaffRole[]; counts: ClassCounts; cancelled: boolean;
};
export type Criterion = { id: string; position: number; label: string; kind: CriterionKind; required: boolean };
export type ClassSession = { id: string; startsAt: string; endsAt: string; venue: string | null; joinUrl: string | null };
export type ClassDetail = ClassSummary & {
  criteria: Criterion[]; sessions: ClassSession[]; staff: { fullName: string; email: string; role: StaffRole }[];
  version: number; cancelledAt: string | null; cancelReason: string | null;
};
export type EvidenceCell = { criterionId: string; status: EvidenceStatus };
export type LearnerState = "ready" | "held" | "released" | "withdrawn";
export type LearnerRow = {
  enrollmentId: string; fullName: string; email: string; organizationName: string | null; state: LearnerState;
  evidence: EvidenceCell[]; certificateCode: string | null; expiresAt: string | null;
  missingRequirements?: string[]; extraPercent?: number | null;
};
export type EvidenceEntry = { status: EvidenceStatus; detail: Record<string, unknown>; note: string | null; recordedBy: string | null; recordedAt: string };
export type AttendanceRow = { enrollmentId: string; fullName: string; present: boolean | null };
export type ReleasePreview = {
  ready: { enrollmentId: string; fullName: string }[];
  held: { enrollmentId: string; fullName: string; reasons: { kind: "missing" | "failed" | "recorded_by_you"; criterionId: string }[] }[];
};
export type Certificate = {
  publicCode: string; status: "valid" | "withdrawn" | "replaced"; fullName: string; courseTitle: string; issuedAt: string; expiresOn: string | null;
};
export type MyEnrollment = {
  enrollmentId: string; classTitle: string; courseTitle: string; kind: ClassKind; startsOn: string; endsOn: string;
  expiresAt: string | null; released: boolean; certificateCode: string | null; done: number; total: number;
};
export type Result = { attemptId: string; status: "submitted" | "graded"; submittedAt: string; score?: number | null; maxScore?: number; passed?: boolean | null; topics?: { topic: string; points: number; maxPoints: number }[]; canAppeal?: boolean };
export type Lesson = { id: string; chapter: string; position: number; title: string; required: boolean; scorm: boolean; status: LessonStatus };
export type MyExam = {
  id: string; title: string; durationMinutes: number; passPercent: number; attemptsLeft: number; openAttemptId: string | null; last: Result | null;
};
export type MyEnrollmentDetail = MyEnrollment & {
  criteria: Criterion[]; evidence: EvidenceCell[]; sessions: ClassSession[]; lessons: Lesson[]; exams: MyExam[];
  assignments: { id: string; title: string; dueAt: string | null; state: AssignmentState; submissionsLeft: number }[];
  requirements: { title: string; met: boolean }[]; extraPercent: number | null; canAskExtension: boolean;
};
export type Question = {
  id: string; position: number; points: number; kind: "single" | "multiple" | "written"; prompt: { text?: string };
  options: { id: string; text: string }[]; saved?: { revision: number; value: string[] } | null;
};
export type Attempt = { id: string; status: "in_progress" | "submitted" | "graded"; serverNow: string; deadlineAt: string; questions: Question[] };
export type SavedAnswer = { accepted: boolean; revision: number; savedAt: string };

export type AdminEnrollment = {
  enrollmentId: string; classId: string; classCode: string; classTitle: string; courseTitle: string; startsOn: string;
  released: boolean; certificateCode: string | null; done: number; total: number;
};
export type ClassTask = { classId: string; classCode: string; classTitle: string; count: number };
export type Overview = {
  users: number; disabledUsers: number; runningClasses: number; upcomingClasses: number;
  waitingGrading: ClassTask[]; readyToRelease: ClassTask[]; validCertificates: number; failedJobs: number; newRegistrations: number;
};
export type AdminCertificate = {
  publicCode: string; status: "valid" | "withdrawn" | "replaced"; statusReason: string | null; fullName: string; email: string;
  classId: string; classCode: string; courseTitle: string; issuedAt: string; expiresOn: string | null;
};
export type FailedJob = { id: number; kind: string; tries: number; error: string | null; recipient: string | null; runAt: string };

export type SeatState = "unassigned" | "invited" | "learning" | "completed";
export type OrderStatus = "quoted" | "confirmed" | "paid" | "cancelled" | "refunded";
export type Order = {
  id: string; number: string; organizationId: string; organizationName: string; classId: string; classCode: string; classTitle: string;
  unitPriceVnd: number; createdAt: string; startsOn: string; endsOn: string; status: OrderStatus; seatsTotal: number;
  seats: Record<SeatState, number>; expiresOn: string; open: boolean;
};
export type Seat = {
  id: string; position: number; state: SeatState; email: string | null; fullName: string | null; passed: boolean | null; certificateCode: string | null;
};
export type ImportRowError = "email_missing" | "email_invalid" | "name_missing" | "too_long" | "duplicate_in_file" | "already_assigned";
export type ImportPreview = {
  rows: { row: number; email: string; fullName: string; error: ImportRowError | null }[]; valid: number; invalid: number; available: number;
};
export type Organization = { id: string; name: string; taxCode: string | null; active: boolean; orders: number; learners: number };
export type OrganizationDetail = Organization & { representatives: { id: string; email: string; fullName: string }[] };
export type CatalogClass = { classId: string; courseTitle: string; kind: ClassKind; startsOn: string; endsOn: string; venue: string | null; seats: "open" | "few" | "full" };
