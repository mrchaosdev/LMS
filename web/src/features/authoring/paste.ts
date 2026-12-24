import { safeHref } from "@/shared/lesson/RichText";
import type { Mark, RichDoc, RichNode } from "@/shared/lesson/types";

/** Ô gộp tách thành ô thường: chữ ở ô đầu, phần còn lại là ô trống, để hàng không lệch. */
function splitCells(doc: Document) {
  doc.querySelectorAll("table").forEach((table) => {
    const rows = [...table.rows];
    rows.forEach((row, r) => {
      for (const cell of [...row.cells]) {
        const { colSpan, rowSpan } = cell;
        cell.removeAttribute("colspan");
        cell.removeAttribute("rowspan");
        cell.removeAttribute("colwidth");
        const empty = () => doc.createElement(cell.tagName);
        for (let i = 1; i < colSpan; i++) cell.after(empty());
        // Cột của ô này tính trên hàng đã tách, để chèn đúng chỗ ở các hàng dưới.
        const column = [...row.cells].indexOf(cell);
        for (let down = 1; down < rowSpan; down++) {
          const next = rows[r + down];
          if (!next) break;
          const before = next.cells[column] ?? null;
          for (let i = 0; i < colSpan; i++) next.insertBefore(empty(), before);
        }
      }
    });
  });
}

/** Word dán danh sách thành từng đoạn có `mso-list`. Gom lại thành danh sách thật, đổi cỡ tiêu đề về 2 và 3. */
export function cleanPasted(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("h1, h4, h5, h6").forEach((h) => {
    const next = doc.createElement(h.tagName === "H1" ? "h2" : "h3");
    next.append(...h.childNodes);
    h.replaceWith(next);
  });
  splitCells(doc);
  let list: HTMLElement | null = null;
  for (const p of [...doc.querySelectorAll<HTMLElement>("p")]) {
    if (!/mso-list:/i.test(p.getAttribute("style") ?? "")) {
      list = null;
      continue;
    }
    let marker = "";
    p.querySelectorAll<HTMLElement>("span").forEach((s) => {
      if (!/mso-list:\s*ignore/i.test(s.getAttribute("style") ?? "")) return;
      marker += s.textContent ?? "";
      s.remove();
    });
    const tag = /^\s*(\d+|[a-z])[.)]/i.test(marker) ? "OL" : "UL";
    if (!list || list.tagName !== tag || p.previousElementSibling !== list) {
      list = doc.createElement(tag);
      p.before(list);
    }
    const item = doc.createElement("li");
    item.append(p);
    p.removeAttribute("style");
    list.append(item);
  }
  return doc.body.innerHTML;
}

/** Chỉ giữ đúng nút, dấu và thuộc tính hợp đồng nhận. */
function keep(node: RichNode): RichNode {
  const out: RichNode = { type: node.type };
  if (node.type === "heading") out.attrs = { level: node.attrs?.level === 3 ? 3 : 2 };
  if (node.text !== undefined) out.text = node.text;
  if (node.content) out.content = node.content.map(keep);
  if (node.marks) {
    const marks = node.marks.flatMap<Mark>((m) => {
      if (m.type === "link") {
        const href = safeHref(m.attrs?.href);
        return href ? [{ type: m.type, attrs: { href } }] : [];
      }
      return ["bold", "italic", "underline"].includes(m.type) ? [{ type: m.type }] : [];
    });
    if (marks.length) out.marks = marks;
  }
  return out;
}

export const toRichDoc = (json: unknown) => keep(json as RichNode) as RichDoc;
