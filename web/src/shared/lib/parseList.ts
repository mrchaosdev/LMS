export type Problem = { key: "noEmail" | "badEmail" | "noName" | "longName" } | { key: "dup"; line: number };
export type Line = { line: number; email: string; fullName: string; problem?: Problem };
export type Entry = { line: number; email: string; fullName: string };

const EMAIL = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;

/** Kiểm cả danh sách một lượt. Trùng email thì dòng đầu được giữ. */
export function checkPeople(entries: Entry[]): Line[] {
  const seen = new Map<string, number>();
  return entries.map(({ line, email: raw, fullName }) => {
    const email = raw.trim().toLowerCase();
    const first = seen.get(email);
    const problem: Problem | undefined = !email
      ? { key: "noEmail" }
      : !EMAIL.test(email) || email.length > 254
        ? { key: "badEmail" }
        : !fullName.trim()
          ? { key: "noName" }
          : fullName.length > 200
            ? { key: "longName" }
            : first
              ? { key: "dup", line: first }
              : undefined;
    if (email && !first) seen.set(email, line);
    return problem ? { line, email, fullName, problem } : { line, email, fullName };
  });
}

/** Mỗi dòng một người, email và họ tên theo thứ tự nào cũng được. Số dòng tính như trong ô đã dán. */
export function parseList(text: string): Line[] {
  return checkPeople(
    text.split("\n").flatMap((raw, index) => {
      // Dòng tiêu đề chép kèm từ Excel không phải là người.
      if (!raw.trim() || (index === 0 && !raw.includes("@") && /e-?mail/i.test(raw))) return [];
      const parts = raw.split(/[\t,;]/).map((p) => p.trim()).filter(Boolean);
      const at = parts.findIndex((p) => p.includes("@"));
      const email = (at >= 0 ? (parts[at] ?? "") : "").replace(/^<|>$/g, "");
      return [{ line: index + 1, email, fullName: parts.filter((_, i) => i !== at).join(" ") }];
    }),
  );
}
