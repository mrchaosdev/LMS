import { formatTime, t } from "@/shared/i18n";

export type SaveStatus = { state: "idle" } | { state: "saving" } | { state: "offline" } | { state: "saved"; at: string };

export function SaveState({ status }: { status: SaveStatus }) {
  return (
    <p role="status" className={`text-table ${status.state === "offline" ? "font-semibold text-wait" : "text-muted"}`}>
      {status.state === "saving" && t("save.saving")}
      {status.state === "offline" && t("save.offline")}
      {status.state === "saved" && t("save.saved", { time: formatTime(status.at) })}
    </p>
  );
}
