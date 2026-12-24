import { useMutation } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { formatTime, t, todayInVietnam } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import type { ClassDetail, ClassSession } from "@/shared/lib/types";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { SessionList } from "@/shared/ui/SessionList";
import { SessionInputs, sessionBody, sessionProblem, type SessionDraft } from "./SessionFields";

const clock = (iso: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));

const draftOf = (s: ClassSession): SessionDraft => ({
  key: s.id,
  date: todayInVietnam(new Date(s.startsAt)),
  from: clock(s.startsAt),
  to: clock(s.endsAt),
  venue: s.venue ?? "",
  join: s.joinUrl ?? "",
});

type Edit = { detail: ClassDetail; session: ClassSession | null; onClose: () => void; onDone: (message: string) => void };

function SessionDialog({ detail, session, onClose, onDone }: Edit) {
  const [draft, setDraft] = useState<SessionDraft>(() => {
    if (session) return draftOf(session);
    const last = detail.sessions.at(-1);
    const base = last ? draftOf(last) : { date: detail.startsOn, from: "08:30", to: "16:30", venue: "", join: "" };
    return { ...base, key: "new", date: detail.startsOn };
  });
  const complete = draft.date && draft.from && draft.to && !sessionProblem(draft);
  const moved =
    !session ||
    (complete &&
      (new Date(sessionBody(draft).startsAt).getTime() !== new Date(session.startsAt).getTime() ||
        new Date(sessionBody(draft).endsAt).getTime() !== new Date(session.endsAt).getTime() ||
        (draft.venue.trim() || null) !== session.venue));
  const save = useMutation({
    mutationFn: () =>
      api<ClassSession>(`/classes/${detail.id}/sessions${session ? `/${session.id}` : ""}`, { method: session ? "PUT" : "POST", body: sessionBody(draft) }),
    onSuccess: () => onDone(t(session ? "cls.session.saved" : "cls.session.added")),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (complete && !save.isPending) save.mutate();
  };
  return (
    <Dialog open onClose={onClose} title={t(session ? "cls.session.edit" : "cls.new.addSession")} description={t("session.tz")}>
      <form className="grid grid-cols-[minmax(0,1fr)] gap-3" onSubmit={submit} noValidate>
        <SessionInputs value={draft} onChange={(change) => setDraft({ ...draft, ...change })} />
        <p role="status" className="border-l-8 border-signal pl-3 font-semibold">
          {moved ? t("cls.session.mail", { n: detail.counts.enrolled }) : t("cls.session.noMail")}
        </p>
        {save.error && (
          <p role="alert" className="font-semibold text-bad">
            {errorText(save.error)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" look="primary" disabled={!complete || save.isPending}>
            {t(session ? "cls.session.save" : "cls.new.addSession")}
          </Button>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function CancelDialog({ detail, session, onClose, onDone }: Edit & { session: ClassSession }) {
  const cancel = useMutation({
    mutationFn: () => api(`/classes/${detail.id}/sessions/${session.id}`, { method: "DELETE" }),
    onSuccess: () => onDone(t("cls.session.cancelled", { time: formatTime(session.startsAt) })),
  });
  const attended = cancel.error instanceof ApiError && cancel.error.status === 409;
  return (
    <Dialog open onClose={onClose} title={t("cls.session.cancelTitle", { time: formatTime(session.startsAt) })} description={t("cls.session.cancelHint", { n: detail.counts.enrolled })}>
      {cancel.error && (
        <p role="alert" className="mb-3 font-semibold text-bad">
          {attended ? t("cls.session.attended") : errorText(cancel.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button look="primary" disabled={cancel.isPending || attended} onClick={() => cancel.mutate()}>
          {t("cls.session.cancelSubmit")}
        </Button>
        <Button onClick={onClose}>{t("reason.keep")}</Button>
      </div>
    </Dialog>
  );
}

export function Sessions({ detail, manage, onDone }: { detail: ClassDetail; manage: boolean; onDone: (message: string) => void }) {
  const [dialog, setDialog] = useState<{ kind: "edit" | "cancel"; session: ClassSession | null } | null>(null);
  const scheduled = detail.kind === "scheduled";
  const close = () => setDialog(null);
  const done = (message: string) => {
    close();
    onDone(message);
  };
  const sessions = [...detail.sessions].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return (
    <section aria-labelledby="sessions" className="grid grid-cols-[minmax(0,1fr)] content-start gap-2">
      <h2 id="sessions" className="text-section">
        {t("cls.info.sessions")}
      </h2>
      {sessions.length ? (
        <SessionList
          sessions={sessions}
          {...(manage
            ? {
                actions: (s: ClassSession) => (
                  <span className="flex flex-wrap gap-2">
                    <Button aria-label={t("cls.session.editOf", { time: formatTime(s.startsAt) })} onClick={() => setDialog({ kind: "edit", session: s })}>
                      {t("cls.session.change")}
                    </Button>
                    <Button aria-label={t("cls.session.cancelOf", { time: formatTime(s.startsAt) })} onClick={() => setDialog({ kind: "cancel", session: s })}>
                      {t("cls.session.cancel")}
                    </Button>
                  </span>
                ),
              }
            : {})}
        />
      ) : (
        <p className="text-muted">{t(scheduled ? "cls.session.none" : "cls.info.noSessions")}</p>
      )}
      {manage && scheduled && (
        <Button className="justify-self-start" disabled={sessions.length >= 60} onClick={() => setDialog({ kind: "edit", session: null })}>
          {t("cls.new.addSession")}
        </Button>
      )}
      {dialog?.kind === "edit" && <SessionDialog detail={detail} session={dialog.session} onClose={close} onDone={done} />}
      {dialog?.kind === "cancel" && dialog.session && <CancelDialog detail={detail} session={dialog.session} onClose={close} onDone={done} />}
    </section>
  );
}
