import { ChevronDown, ChevronUp, Copy, Plus, Trash2, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { t } from "@/shared/i18n";
import type { Block, BlockType } from "@/shared/lesson/types";
import { Button } from "@/shared/ui/Button";
import { BlockFields, newBlock } from "./BlockFields";
import type { LessonSaver, Snapshot } from "./saver";

const TYPES: BlockType[] = ["text", "image", "video", "file", "quiz", "scenario"];
const ICON = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-field hover:bg-selected disabled:text-muted disabled:opacity-40 disabled:hover:bg-paper";

function Types({ onPick, onClose }: { onPick: (type: BlockType) => void; onClose?: () => void }) {
  return (
    <div role="group" aria-label={t("block.add")} className="flex flex-wrap items-center gap-2">
      {TYPES.map((type, i) => (
        <Button key={type} autoFocus={i === 0 && onClose !== undefined} onClick={() => onPick(type)}>
          {t(`block.${type}`)}
        </Button>
      ))}
      {onClose && (
        <button type="button" className="min-h-11 px-2 underline underline-offset-4" onClick={onClose}>
          {t("common.cancel")}
        </button>
      )}
    </div>
  );
}

/** Danh sách khối của bài: thêm ở bất kỳ chỗ nào, lên, xuống, chép, bỏ có hoàn tác. */
export function Blocks({ saver, snap, courseId }: { saver: LessonSaver; snap: Snapshot; courseId: string }) {
  const blocks = snap.content.blocks ?? [];
  const [insert, setInsert] = useState<number | null>(null);
  const [removed, setRemoved] = useState<{ block: Block; at: number } | null>(null);
  const [say, setSay] = useState("");
  // Sau khi thêm, chuyển hoặc hoàn tác: đưa tiêu điểm tới đúng chỗ vừa đổi.
  const want = useRef<string>("");
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!want.current) return;
    const target = root.current?.querySelector<HTMLElement>(want.current);
    if (!target) return;
    want.current = "";
    target.focus();
    target.scrollIntoView({ block: "nearest" });
  });

  const write = (next: Block[]) => saver.change((c) => ({ ...c, blocks: next }));
  const add = (block: Block, at: number, message: string) => {
    want.current = `[data-block="${block.id}"]`;
    setSay(message);
    write([...blocks.slice(0, at), block, ...blocks.slice(at)]);
    setInsert(null);
  };
  const move = (index: number, by: number) => {
    const next = [...blocks];
    const [block] = next.splice(index, 1);
    if (!block) return;
    next.splice(index + by, 0, block);
    const stillCan = by < 0 ? index + by > 0 : index + by < next.length - 1;
    want.current = `[data-block="${block.id}"] [data-move="${(by < 0) === stillCan ? "up" : "down"}"]`;
    setSay(t("block.moved", { n: index + by + 1, total: next.length }));
    write(next);
  };
  const remove = (index: number) => {
    const block = blocks[index];
    if (!block) return;
    setRemoved({ block, at: index });
    want.current = "[data-undo]";
    write(blocks.filter((b) => b.id !== block.id));
  };
  const full = blocks.length >= 100;

  const undo = removed && (
    <div role="status" className="flex flex-wrap items-center gap-3 border-l-8 border-signal bg-surface p-3">
      <p>{t("block.removed", { type: t(`block.${removed.block.type}`) })}</p>
      <Button
        data-undo
        onClick={() => {
          add(removed.block, removed.at, t("block.restored"));
          setRemoved(null);
        }}
      >
        {t("block.undo")}
      </Button>
    </div>
  );

  return (
    <div ref={root} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      <p className="sr-only" role="status">
        {say}
      </p>
      {blocks.length === 0 && (
        <div className="grid gap-1">
          {undo}
          <p className="text-section font-bold">{t("block.emptyTitle")}</p>
          <p className="text-muted">{t("block.emptyHint")}</p>
        </div>
      )}
      {blocks.map((block, i) => {
        const name = t("block.name", { n: i + 1, total: blocks.length, type: t(`block.${block.type}`) });
        const wrong = Object.entries(snap.fields).filter(([key]) => key === `blocks.${i}` || key.startsWith(`blocks.${i}.`));
        const tools: [string, LucideIcon, () => void, boolean, "up" | "down" | undefined][] = [
          [t("block.up"), ChevronUp, () => move(i, -1), i === 0, "up"],
          [t("block.down"), ChevronDown, () => move(i, 1), i === blocks.length - 1, "down"],
          [t("block.copy"), Copy, () => add({ ...block, id: crypto.randomUUID() } as Block, i + 1, t("block.copied")), full, undefined],
          [t("block.remove"), Trash2, () => remove(i), false, undefined],
        ];
        return (
          <div key={block.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
            {removed?.at === i && blocks.length > 0 && undo}
            {insert === i ? (
              <div className="border-l-8 border-safety bg-surface p-3">
                <Types onPick={(type) => add(newBlock(type), i, t("block.added"))} onClose={() => setInsert(null)} />
              </div>
            ) : (
              !full && (
                <button type="button" aria-label={t("block.insert", { n: i + 1 })} className="flex min-h-11 items-center gap-2 text-table font-semibold text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line hover:text-ink" onClick={() => setInsert(i)}>
                  <Plus className="size-4" aria-hidden="true" />
                  {t("block.insertShort")}
                </button>
              )
            )}
            <article id={`sua-${block.id}`} data-block={block.id} tabIndex={-1} aria-label={name} className="grid min-w-0 scroll-mt-4 grid-cols-[minmax(0,1fr)] gap-3 border-l-4 border-line pl-3 focus-within:border-brand">
              <div className="flex flex-wrap items-center justify-between gap-x-3">
                <h3 className="text-table text-muted">{name}</h3>
                <div className="flex flex-wrap">
                  {tools.map(([label, Icon, action, disabled, way]) => (
                    <button key={label} type="button" data-move={way} className={ICON} aria-label={`${label}: ${name}`} title={label} disabled={disabled} onClick={action}>
                      <Icon className="size-5" aria-hidden="true" />
                    </button>
                  ))}
                </div>
              </div>
              {wrong.map(([key, message]) => (
                <p key={key} role="alert" className="font-semibold text-bad">
                  {message}
                </p>
              ))}
              <BlockFields
                key={snap.epoch}
                block={block}
                label={name}
                courseId={courseId}
                assets={snap.assets}
                onAsset={(a) => saver.addAsset(a)}
                // Tệp tải xong muộn vẫn ghi đúng khối, dù trong lúc đó bài đã đổi.
                onChange={(next) => saver.change((c) => ({ ...c, blocks: (c.blocks ?? []).map((b) => (b.id === next.id ? next : b)) }))}
              />
            </article>
          </div>
        );
      })}
      {removed && removed.at >= blocks.length && blocks.length > 0 && undo}
      {!full && (
        <div className="mt-4 grid gap-2 border-t-2 border-ink pt-3">
          <p className="font-semibold">{t("block.addEnd")}</p>
          <Types onPick={(type) => add(newBlock(type), blocks.length, t("block.added"))} />
        </div>
      )}
    </div>
  );
}
