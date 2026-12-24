import { t } from "@/shared/i18n";
import { checkPeople, type Problem } from "@/shared/lib/parseList";
import type { ImportRowError } from "@/shared/lib/types";

/** `server`: lỗi chỉ máy chủ biết (người đã có trong đơn). Sửa dòng thì bỏ. */
export type Row = { line: number; email: string; fullName: string; server?: string | undefined };
export type Checked = Row & { error?: string | undefined };

const FROM_FILE: Record<ImportRowError, Parameters<typeof t>[0]> = {
  email_missing: "assign.fix.noEmail",
  email_invalid: "assign.fix.badEmail",
  name_missing: "assign.fix.noName",
  too_long: "assign.fix.longName",
  duplicate_in_file: "assign.fix.dupFile",
  already_assigned: "assign.fix.assigned",
};

/** Lỗi trùng trong file do trình duyệt tự tính lại, để bỏ dòng đầu thì dòng sau hết lỗi. */
export const serverError = (code: ImportRowError | null) => (code && code !== "duplicate_in_file" ? t(FROM_FILE[code]) : undefined);

const describe = (p: Problem) => (p.key === "dup" ? t("assign.fix.dup", { line: p.line }) : t(`assign.fix.${p.key}`));

export function check(rows: Row[]): Checked[] {
  const local = checkPeople(rows);
  return rows.map((row, i) => {
    const problem = local[i]?.problem;
    return { ...row, error: problem ? describe(problem) : row.server };
  });
}
