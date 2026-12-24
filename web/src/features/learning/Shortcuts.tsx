import { useEffect, useState } from "react";
import { t, type Key } from "@/shared/i18n";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";

const PAGE: [string, Key][] = [
  ["Alt + Shift + N", "keys.next"],
  ["Alt + Shift + P", "keys.prev"],
  ["Alt + Shift + F", "keys.focus"],
  ["Alt + Shift + G", "keys.note"],
  ["Alt + Shift + H", "keys.help"],
];
const player = (): [string, Key][] => [
  ["Space, K", "keys.play"],
  [t("keys.lr"), "keys.seek"],
  [t("keys.ud"), "keys.volume"],
  ["M", "keys.mute"],
  ["C", "keys.captions"],
  ["F", "keys.full"],
  ["P", "keys.pip"],
  ["< >", "keys.speed"],
];

type Actions = { next: () => void; prev: () => void; focus: () => void; note: () => void };

/** Phím tắt của trang học. Luôn kèm Alt và Shift nên không đè phím đọc của trình đọc màn hình. */
export function Shortcuts({ next, prev, focus, note }: Actions) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      const run = { KeyN: next, KeyP: prev, KeyF: focus, KeyG: note, KeyH: () => setOpen(true) }[e.code];
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, focus, note]);
  const table = (title: Key, rows: [string, Key][]) => (
    <table className="w-full text-left">
      <caption className="pb-1 text-left font-bold">{t(title)}</caption>
      <tbody>
        {rows.map(([keys, label]) => (
          <tr key={label} className="border-b border-line">
            <th scope="row" className="py-2 pr-3 font-semibold whitespace-nowrap">
              <kbd className="font-sans">{keys}</kbd>
            </th>
            <td className="py-2">{t(label)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <>
      <button type="button" className="inline-flex min-h-11 items-center underline underline-offset-4 max-lg:hidden" onClick={() => setOpen(true)}>
        {t("keys.title")}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t("keys.title")}>
        <div className="grid gap-4">
          {table("keys.page", PAGE)}
          {table("keys.player", player())}
          <p className="text-table text-muted">{t("keys.playerHint")}</p>
          <Button className="justify-self-start" onClick={() => setOpen(false)}>
            {t("common.close")}
          </Button>
        </div>
      </Dialog>
    </>
  );
}
