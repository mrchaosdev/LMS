/** Nơi duy nhất dùng localStorage: giữ đáp án thi và bài đang soạn chưa được máy chủ nhận, theo người dùng. */
export type DraftAnswer = { revision: number; value: string[] };
export type Draft = Record<string, DraftAnswer>;

const keyOf = (userId: string, attemptId: string) => `lms:draft:${userId}:${attemptId}`;

export function readDraft(userId: string, attemptId: string): Draft {
  try {
    return JSON.parse(localStorage.getItem(keyOf(userId, attemptId)) ?? "{}") as Draft;
  } catch {
    return {};
  }
}

function writeDraft(userId: string, attemptId: string, draft: Draft) {
  try {
    if (Object.keys(draft).length === 0) localStorage.removeItem(keyOf(userId, attemptId));
    else localStorage.setItem(keyOf(userId, attemptId), JSON.stringify(draft));
  } catch {
    // Trình duyệt chặn lưu hoặc hết chỗ: đáp án vẫn còn trong trang đang mở.
  }
}

export function keepAnswer(userId: string, attemptId: string, questionId: string, answer: DraftAnswer) {
  writeDraft(userId, attemptId, { ...readDraft(userId, attemptId), [questionId]: answer });
}

/** Máy chủ đã nhận bản `revision`. Bản mới hơn nhập trong lúc chờ thì vẫn giữ. */
export function answerAccepted(userId: string, attemptId: string, questionId: string, revision: number) {
  const draft = readDraft(userId, attemptId);
  if (!draft[questionId] || draft[questionId].revision > revision) return;
  delete draft[questionId];
  writeDraft(userId, attemptId, draft);
}

export const clearDraft = (userId: string, attemptId: string) => writeDraft(userId, attemptId, {});

const lessonKey = (userId: string, lessonId: string) => `lms:lesson:${userId}:${lessonId}`;

export function readLessonDraft<T>(userId: string, lessonId: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(lessonKey(userId, lessonId)) ?? "null") as T | null;
  } catch {
    return null;
  }
}

/** Trả `false` khi trình duyệt không cho lưu: lúc đó rời trang là mất chữ, phải cảnh báo. */
export function keepLessonDraft(userId: string, lessonId: string, value: unknown): boolean {
  try {
    if (value === null) localStorage.removeItem(lessonKey(userId, lessonId));
    else localStorage.setItem(lessonKey(userId, lessonId), JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
