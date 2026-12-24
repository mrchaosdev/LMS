/** Nơi duy nhất dùng localStorage: giữ đáp án thi chưa được máy chủ nhận, theo người dùng và lượt thi. */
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
