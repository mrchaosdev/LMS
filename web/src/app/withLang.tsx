import type { ComponentType } from "react";
import { useLang } from "@/shared/i18n";

/** Đổi ngôn ngữ thì vẽ lại trang, giữ nguyên dữ liệu đang nhập. */
export function withLang(Page: ComponentType) {
  return function Translated() {
    useLang();
    return <Page />;
  };
}
