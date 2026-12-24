import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { t } from "@/shared/i18n";
import { clock } from "./ranges";
import { parseVtt } from "./vtt";

type Props = { captions: string | undefined; plain: string; at: number; onSeek: (seconds: number) => void };

/** Lời thoại lấy từ phụ đề, bấm câu nào nhảy tới câu đó. Không có phụ đề thì dùng chữ người soạn nhập. */
export function Transcript({ captions, plain, at, onSeek }: Props) {
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ["captions", captions],
    queryFn: async ({ signal }) => {
      const response = await fetch(captions ?? "", { signal });
      if (!response.ok) throw new Error(String(response.status));
      return parseVtt(await response.text());
    },
    enabled: open && Boolean(captions),
    staleTime: Infinity,
  });
  if (!captions && !plain) return null;
  const lines = query.data ?? [];
  const now = lines.findLastIndex((l) => l.start <= at + 0.05);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">{t("lessonView.transcript")}</summary>
      {lines.length > 0 ? (
        <ol className="max-h-80 overflow-y-auto border-y border-line text-body">
          {lines.map((line, i) => (
            <li key={`${line.start}-${i}`} className="border-b border-line last:border-b-0">
              <button type="button" aria-current={i === now ? "true" : undefined} className="flex min-h-11 w-full items-baseline gap-3 px-2 py-2 text-left hover:bg-selected aria-[current=true]:bg-selected aria-[current=true]:font-semibold" onClick={() => onSeek(line.start)}>
                <span className="text-table tabular-nums text-muted">{clock(line.start)}</span>
                <span className="min-w-0 break-words">{line.text}</span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <>
          {query.isError && <p role="alert" className="text-bad">{t("player.noLines")}</p>}
          <p className="break-words whitespace-pre-line">{plain}</p>
        </>
      )}
    </details>
  );
}
