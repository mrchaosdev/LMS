import type { ReactNode } from "react";
import { formatTime, t } from "@/shared/i18n";
import type { ClassSession } from "@/shared/lib/types";

export function SessionList({ sessions, actions }: { sessions: ClassSession[]; actions?: (session: ClassSession) => ReactNode }) {
  return (
    <div>
      <p className="text-table text-muted">{t("session.tz")}</p>
      <ol>
        {sessions.map((s) => (
          <li key={s.id} className="grid gap-1 border-t border-line py-3">
            <p className="font-semibold">
              <time dateTime={s.startsAt}>{formatTime(s.startsAt)}</time> - <time dateTime={s.endsAt}>{formatTime(s.endsAt)}</time>
            </p>
            {s.venue && <p className="break-words">{s.venue}</p>}
            {s.joinUrl?.startsWith("https://") && (
              <a href={s.joinUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-self-start font-semibold underline underline-offset-4">
                {t("session.online")}
              </a>
            )}
            {!s.venue && !s.joinUrl && <p className="text-muted">{t("session.noPlace")}</p>}
            {actions?.(s)}
          </li>
        ))}
      </ol>
    </div>
  );
}
