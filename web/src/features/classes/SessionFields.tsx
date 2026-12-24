import { t, todayInVietnam } from "@/shared/i18n";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";

export type SessionDraft = { key: string; date: string; from: string; to: string; venue: string; join: string };

const at = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`);

export const sessionProblem = (s: SessionDraft) => (s.to <= s.from && s.to !== "") || (s.join.trim() !== "" && !s.join.trim().startsWith("https://"));

export const sessionBody = (s: SessionDraft) => ({
  startsAt: at(s.date, s.from).toISOString(),
  endsAt: at(s.date, s.to).toISOString(),
  venue: s.venue.trim() || null,
  joinUrl: s.join.trim() || null,
});

/** Buổi mới chép giờ và địa điểm buổi trước, ngày tăng thêm một. */
function next(sessions: SessionDraft[], firstDate: string): SessionDraft {
  const last = sessions.at(-1);
  const date = last?.date ? todayInVietnam(new Date(at(last.date, "12:00").getTime() + 86_400_000)) : firstDate;
  return { key: crypto.randomUUID(), date, from: last?.from ?? "08:30", to: last?.to ?? "16:30", venue: last?.venue ?? "", join: last?.join ?? "" };
}

export function SessionInputs({ value: s, onChange }: { value: SessionDraft; onChange: (change: Partial<SessionDraft>) => void }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-3">
      <Field label={t("cls.new.date")} type="date" required value={s.date} onChange={(e) => onChange({ date: e.target.value })} />
      <Field label={t("cls.new.from")} type="time" required value={s.from} onChange={(e) => onChange({ from: e.target.value })} />
      <Field label={t("cls.new.to")} type="time" required value={s.to} onChange={(e) => onChange({ to: e.target.value })} error={s.to !== "" && s.to <= s.from ? t("cls.new.badTime") : undefined} />
      <div className="sm:col-span-3">
        <Field label={t("cls.new.venue")} maxLength={300} value={s.venue} onChange={(e) => onChange({ venue: e.target.value })} />
      </div>
      <div className="sm:col-span-3">
        <Field
          label={t("cls.new.join")}
          type="url"
          maxLength={500}
          value={s.join}
          onChange={(e) => onChange({ join: e.target.value })}
          error={s.join.trim() && !s.join.trim().startsWith("https://") ? t("cls.new.badUrl") : undefined}
        />
      </div>
    </div>
  );
}

type Props = { sessions: SessionDraft[]; onChange: (next: SessionDraft[]) => void; firstDate: string };

export function SessionFields({ sessions, onChange, firstDate }: Props) {
  const patch = (key: string, change: Partial<SessionDraft>) => onChange(sessions.map((s) => (s.key === key ? { ...s, ...change } : s)));
  return (
    <div className="grid gap-3">
      {sessions.map((s, i) => (
        <fieldset key={s.key} className="bg-paper p-4">
          <legend className="float-left w-full pb-2 text-section font-bold">{t("cls.new.session", { n: i + 1 })}</legend>
          <div className="clear-left">
            <SessionInputs value={s} onChange={(change) => patch(s.key, change)} />
          </div>
          <Button className="mt-3" onClick={() => onChange(sessions.filter((x) => x.key !== s.key))}>
            {t("cls.new.removeSession", { n: i + 1 })}
          </Button>
        </fieldset>
      ))}
      <Button className="justify-self-start" disabled={sessions.length >= 60} onClick={() => onChange([...sessions, next(sessions, firstDate)])}>
        {t("cls.new.addSession")}
      </Button>
    </div>
  );
}
