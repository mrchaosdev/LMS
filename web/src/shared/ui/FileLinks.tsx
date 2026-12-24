import type { ReactNode } from "react";
import { fileSize } from "@/shared/lesson/format";

type File = { id?: string; fileName: string; bytes: number; url: string };

/** Tệp đính kèm: bấm tên để tải. */
export function FileLinks({ files, action }: { files: File[]; action?: (file: File) => ReactNode }) {
  return (
    <ul className="border-t border-line">
      {files.map((f) => (
        <li key={f.id ?? f.url} className="flex flex-wrap items-center gap-x-3 border-b border-line py-1">
          <a href={f.url} download={f.fileName} className="inline-flex min-h-11 min-w-0 flex-1 basis-48 items-center font-semibold break-all underline underline-offset-4">
            {f.fileName}
          </a>
          <span className="text-table text-muted">{fileSize(f.bytes)}</span>
          {action?.(f)}
        </li>
      ))}
    </ul>
  );
}
