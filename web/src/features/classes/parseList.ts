export type Line = {
  line: number;
  email: string;
  fullName: string;
  problem?: { key: "noEmail" | "badEmail" | "noName" | "longName" } | { key: "dup"; line: number };
};

const EMAIL = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;

/** Mỗi dòng một người, email và họ tên theo thứ tự nào cũng được. Số dòng tính như trong ô đã dán. */
export function parseList(text: string): Line[] {
  const seen = new Map<string, number>();
  return text.split("\n").flatMap((raw, index) => {
    if (!raw.trim()) return [];
    const parts = raw.split(/[\t,;]/).map((p) => p.trim()).filter(Boolean);
    const at = parts.findIndex((p) => p.includes("@"));
    const email = (at >= 0 ? (parts[at] ?? "") : "").replace(/^<|>$/g, "").toLowerCase();
    const fullName = parts.filter((_, i) => i !== at).join(" ");
    const line = index + 1;
    const first = seen.get(email);
    const problem: Line["problem"] = !email
      ? { key: "noEmail" }
      : !EMAIL.test(email) || email.length > 254
        ? { key: "badEmail" }
        : !fullName
          ? { key: "noName" }
          : fullName.length > 200
            ? { key: "longName" }
            : first
              ? { key: "dup", line: first }
              : undefined;
    if (email && !first) seen.set(email, line);
    return [problem ? { line, email, fullName, problem } : { line, email, fullName }];
  });
}
