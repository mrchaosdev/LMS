import type { ReactNode, Ref } from "react";

type Props = { list: { top: Ref<HTMLDivElement>; stale: boolean }; children: ReactNode };

/** Đầu danh sách nhận tiêu điểm khi sang trang; đang tải thì mờ đi chứ không nháy trắng. */
export function ListFrame({ list, children }: Props) {
  return (
    <div ref={list.top} tabIndex={-1} aria-busy={list.stale} className={`min-w-0 scroll-mt-4 transition-opacity duration-150 ${list.stale ? "opacity-50" : ""}`}>
      {children}
    </div>
  );
}
