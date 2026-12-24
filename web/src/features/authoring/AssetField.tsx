import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { t } from "@/shared/i18n";
import { useList } from "@/shared/lib/useList";
import { fileSize } from "@/shared/lesson/format";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import type { Asset } from "./types";
import { sendFile } from "./upload";
import { Uploader } from "./Uploader";

type Kind = Asset["kind"];

function Library({ courseId, kind, onPick }: { courseId: string; kind: Kind; onPick: (a: Asset) => void }) {
  // Trang và chữ tìm của kho nằm trên URL dưới tiền tố riêng, không đụng bài đang mở.
  const list = useList<Asset>(["assets", courseId, kind], `/courses/${courseId}/assets`, { filters: ["q"], fixed: { kind }, prefix: "kho." });
  return (
    <div className="grid gap-3">
      <SearchField label={t("asset.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
      {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
      {!list.rows ? (
        !list.error && <Loading />
      ) : list.rows.length === 0 ? (
        <EmptyState title={t(list.filtered ? "list.none" : "asset.empty")} {...(list.filtered ? {} : { hint: t("asset.emptyHint") })} />
      ) : (
        <ul className="border-t-2 border-ink">
          {list.rows.map((a) => (
            <li key={a.id} className="border-b border-line">
              <button type="button" className="flex min-h-14 w-full items-center gap-3 px-2 py-2 text-left hover:bg-selected" onClick={() => onPick(a)}>
                {a.kind === "image" && <img src={a.url} alt="" loading="lazy" className="size-12 shrink-0 rounded-field bg-surface object-cover" />}
                <span className="min-w-0">
                  <b className="block break-all">{a.fileName}</b>
                  <span className="text-table text-muted">
                    {fileSize(a.bytes)}. {t("asset.usedIn", { n: a.usedIn })}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Pager list={list} />
    </div>
  );
}

type Props = {
  label: string;
  courseId: string;
  kind: Kind;
  asset: Asset | undefined;
  onPick: (asset: Asset | null) => void;
};

/** Ô chọn tệp của một khối: tải mới hoặc lấy từ kho của khóa. */
export function AssetField({ label, courseId, kind, asset, onPick }: Props) {
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  // Tải lâu: chọn xong thì ghi vào khối như lúc này, không phải như lúc bắt đầu tải.
  const pick = useRef(onPick);
  pick.current = onPick;
  const upload = async (file: File, signal: AbortSignal, onPercent: (n: number) => void) => {
    const query = new URLSearchParams({ kind, name: file.name.slice(-200) });
    const made = await sendFile<Asset>(`/courses/${courseId}/assets?${query}`, file, "application/octet-stream", signal, onPercent);
    void client.invalidateQueries({ queryKey: ["assets", courseId] });
    pick.current(made);
  };
  return (
    <div role="group" aria-label={label} className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      <p className="font-semibold">{label}</p>
      {asset && (
        <div className="flex flex-wrap items-center gap-3 border-l-8 border-ok bg-surface p-3">
          {asset.kind === "image" && <img src={asset.url} alt="" className="max-h-40 max-w-full rounded-field object-contain" />}
          <p className="min-w-0 flex-1 basis-40 break-all">
            <b className="block">{asset.fileName}</b>
            <span className="text-table text-muted">{fileSize(asset.bytes)}</span>
          </p>
          <Button onClick={() => onPick(null)}>{t("asset.clear")}</Button>
        </div>
      )}
      <Uploader kind={kind} label={t(asset ? "asset.replace" : "asset.upload")} run={upload} beside={<Button onClick={() => setOpen(true)}>{t("asset.library")}</Button>} />
      <Dialog open={open} onClose={() => setOpen(false)} title={t("asset.libraryTitle")}>
        <Library
          courseId={courseId}
          kind={kind}
          onPick={(a) => {
            setOpen(false);
            onPick(a);
          }}
        />
        <Button className="mt-2" onClick={() => setOpen(false)}>
          {t("common.close")}
        </Button>
      </Dialog>
    </div>
  );
}
