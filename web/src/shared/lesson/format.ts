import { getLang } from "@/shared/i18n";

export function fileSize(bytes: number) {
  const [value, unit] = bytes >= 1024 * 1024 ? [bytes / (1024 * 1024), "MB"] : [Math.max(1, bytes / 1024), "KB"];
  return `${new Intl.NumberFormat(getLang(), { maximumFractionDigits: 1 }).format(value)} ${unit}`;
}
