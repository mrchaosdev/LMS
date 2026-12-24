export const STATUSES = ["new", "contacted", "enrolled", "declined"] as const;
export type RegistrationStatus = (typeof STATUSES)[number];
export type Registration = {
  id: string; reference: string; version: number; courseId: string; courseTitle: string; classId: string | null; classCode: string | null;
  fullName: string; email: string; phone: string; company: string | null; seats: number; note: string; status: RegistrationStatus;
  staffNote: string; handledBy: string | null; createdAt: string;
  orderId: string | null; orderNumber: string | null;
};
export const TONE = { new: "wait", contacted: "neutral", enrolled: "ok", declined: "neutral" } as const;
