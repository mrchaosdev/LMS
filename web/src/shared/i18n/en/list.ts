import type { list as vi } from "../vi/list";

export const list: Record<keyof typeof vi, string> = {
  "list.pager": "Pages",
  "list.range": "{from} to {to} of {total}",
  "list.prev": "Previous",
  "list.next": "Next",
  "list.of": "{page} / {last}",
  "list.page": "Page {n}",
  "list.size": "Per page",
  "list.jump": "Go to page",
  "list.clear": "Clear filters",
  "list.none": "Nothing matches these filters",
};
