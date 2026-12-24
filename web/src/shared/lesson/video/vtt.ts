export type Line = { start: number; end: number; text: string };

const seconds = (stamp: string) => stamp.split(":").reduce((sum, part) => sum * 60 + Number(part.replace(",", ".")), 0);

/** Đọc phụ đề WebVTT thành từng câu để làm lời thoại. Bỏ thẻ định dạng, giữ chữ. */
export function parseVtt(source: string): Line[] {
  return source.split(/\r?\n\r?\n+/).flatMap((block) => {
    const rows = block.split(/\r?\n/);
    const at = rows.findIndex((r) => r.includes("-->"));
    if (at < 0) return [];
    const [from = "", rest = ""] = rows[at]!.split("-->");
    const start = seconds(from.trim());
    const end = seconds(rest.trim().split(/\s+/)[0] ?? "");
    const text = rows.slice(at + 1).join(" ").replace(/<[^>]*>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
    return Number.isFinite(start) && text ? [{ start, end, text }] : [];
  });
}
