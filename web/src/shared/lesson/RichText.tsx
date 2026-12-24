import { createElement, type ReactNode } from "react";
import type { RichDoc, RichNode } from "./types";

export const safeHref = (href: string | undefined) => (href && /^(https:\/\/|mailto:)/i.test(href) ? href : null);

const TAGS: Record<string, string> = {
  paragraph: "p",
  bulletList: "ul",
  orderedList: "ol",
  listItem: "li",
  blockquote: "blockquote",
  tableRow: "tr",
  tableHeader: "th",
  tableCell: "td",
};

function inline(node: RichNode, key: number): ReactNode {
  return (node.marks ?? []).reduce<ReactNode>((inner, mark) => {
    if (mark.type === "bold") return <strong key={key}>{inner}</strong>;
    if (mark.type === "italic") return <em key={key}>{inner}</em>;
    if (mark.type === "underline") return <u key={key}>{inner}</u>;
    const href = mark.type === "link" ? safeHref(mark.attrs?.href) : null;
    return href ? (
      <a key={key} href={href} target="_blank" rel="noopener noreferrer">
        {inner}
      </a>
    ) : (
      inner
    );
  }, node.text);
}

function render(node: RichNode, key: number): ReactNode {
  if (node.type === "text") return <span key={key}>{inline(node, key)}</span>;
  if (node.type === "hardBreak") return <br key={key} />;
  const children = node.content?.map(render);
  if (node.type === "heading") return createElement(node.attrs?.level === 3 ? "h4" : "h3", { key }, children);
  if (node.type === "table")
    return (
      <div key={key} className="overflow-x-auto" role="region" tabIndex={0}>
        <table>
          <tbody>{children}</tbody>
        </table>
      </div>
    );
  const tag = TAGS[node.type];
  // Đoạn trống vẫn giữ một dòng như lúc soạn.
  return tag ? createElement(tag, { key }, children ?? (tag === "p" ? <br /> : null)) : null;
}

/** Vẽ cây chữ bằng thẻ React. Nút lạ bị bỏ qua, không bao giờ chèn HTML. */
export function RichText({ doc }: { doc: RichDoc }) {
  return <div className="rich">{doc.content?.map(render)}</div>;
}
