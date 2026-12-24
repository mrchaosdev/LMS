import { TableKit } from "@tiptap/extension-table";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Bold, Italic, Link2, List, ListOrdered, Quote, Table, Underline, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { t, type Key } from "@/shared/i18n";
import { safeHref } from "@/shared/lesson/RichText";
import type { RichDoc } from "@/shared/lesson/types";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { cleanPasted, toRichDoc } from "./paste";

const TOOL = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-field px-2 hover:bg-selected aria-pressed:bg-ink aria-pressed:text-paper";

function Toolbar({ editor, onLink }: { editor: Editor; onLink: () => void }) {
  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      style: e.isActive("heading", { level: 2 }) ? "2" : e.isActive("heading", { level: 3 }) ? "3" : "0",
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      bulletList: e.isActive("bulletList"),
      orderedList: e.isActive("orderedList"),
      blockquote: e.isActive("blockquote"),
      link: e.isActive("link"),
      table: e.isActive("table"),
    }),
  });
  const run = () => editor.chain().focus();
  const tools: [Exclude<keyof typeof on, "style" | "table">, LucideIcon, () => void][] = [
    ["bold", Bold, () => run().toggleBold().run()],
    ["italic", Italic, () => run().toggleItalic().run()],
    ["underline", Underline, () => run().toggleUnderline().run()],
    ["bulletList", List, () => run().toggleBulletList().run()],
    ["orderedList", ListOrdered, () => run().toggleOrderedList().run()],
    ["blockquote", Quote, () => run().toggleBlockquote().run()],
    ["link", Link2, onLink],
  ];
  const tableTools: [Key, () => void][] = [
    ["rte.addRow", () => run().addRowAfter().run()],
    ["rte.addColumn", () => run().addColumnAfter().run()],
    ["rte.deleteRow", () => run().deleteRow().run()],
    ["rte.deleteColumn", () => run().deleteColumn().run()],
    ["rte.deleteTable", () => run().deleteTable().run()],
  ];
  return (
    <div role="toolbar" aria-label={t("rte.toolbar")} className="flex flex-wrap items-center gap-1 border-b border-line bg-surface p-1">
      <select
        aria-label={t("rte.style")}
        className="min-h-11 rounded-field border border-control bg-paper px-2"
        value={on.style}
        onChange={(e) => (e.target.value === "0" ? run().setParagraph().run() : run().setHeading({ level: e.target.value === "2" ? 2 : 3 }).run())}
      >
        <option value="0">{t("rte.paragraph")}</option>
        <option value="2">{t("rte.h2")}</option>
        <option value="3">{t("rte.h3")}</option>
      </select>
      {tools.map(([name, Icon, action]) => (
        <button key={name} type="button" className={TOOL} aria-pressed={on[name]} aria-label={t(`rte.${name}`)} title={t(`rte.${name}`)} onClick={action}>
          <Icon className="size-5" aria-hidden="true" />
        </button>
      ))}
      {!on.table && (
        <button type="button" className={TOOL} aria-label={t("rte.table")} title={t("rte.table")} onClick={() => run().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()}>
          <Table className="size-5" aria-hidden="true" />
        </button>
      )}
      {on.table &&
        tableTools.map(([key, action]) => (
          <button key={key} type="button" className={`${TOOL} text-table font-semibold`} onClick={action}>
            {t(key)}
          </button>
        ))}
    </div>
  );
}

export function TextEditor({ label, doc, onChange }: { label: string; doc: RichDoc; onChange: (doc: RichDoc) => void }) {
  const [link, setLink] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        strike: false,
        horizontalRule: false,
        link: { openOnClick: false, defaultProtocol: "https", isAllowedUri: (url) => safeHref(url) !== null },
      }),
      TableKit,
    ],
    content: doc,
    editorProps: {
      transformPastedHTML: cleanPasted,
      attributes: { "aria-label": label, "aria-multiline": "true", role: "textbox", class: "px-3 py-3" },
    },
    onUpdate: ({ editor: e }) => onChange(toRichDoc(e.getJSON())),
  });

  const apply = () => {
    const typed = (link ?? "").trim();
    const href = typed && !/^[a-z]+:/i.test(typed) ? `https://${typed}` : typed;
    if (href && !safeHref(href)) return setBad(true);
    const chain = editor.chain().focus().extendMarkRange("link");
    if (!href) chain.unsetLink().run();
    else if (editor.state.selection.empty && !editor.isActive("link")) chain.insertContent({ type: "text", text: typed, marks: [{ type: "link", attrs: { href } }] }).run();
    else chain.setLink({ href }).run();
    setLink(null);
  };

  return (
    <div className="rounded-field border border-control bg-paper">
      <Toolbar
        editor={editor}
        onLink={() => {
          setBad(false);
          setLink((editor.getAttributes("link").href as string | undefined) ?? "");
        }}
      />
      {link !== null && (
        <div className="flex flex-wrap items-end gap-2 border-b border-line p-2">
          <div className="min-w-0 flex-1 basis-56">
            <Field
              label={t("rte.linkField")}
              autoFocus
              value={link}
              error={bad ? t("rte.linkBad") : undefined}
              onChange={(e) => setLink(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && apply()}
            />
          </div>
          <Button look="primary" onClick={apply}>
            {t("rte.linkApply")}
          </Button>
          <Button onClick={() => setLink(null)}>{t("common.cancel")}</Button>
        </div>
      )}
      <EditorContent editor={editor} className="rich" />
    </div>
  );
}
