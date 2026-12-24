import { useState } from "react";
import { t } from "@/shared/i18n";
import { errorText } from "@/shared/lib/api";
import { usePreferences, type Preferences } from "@/shared/lib/prefs";
import { Button } from "@/shared/ui/Button";
import { Loading } from "@/shared/ui/Loading";

function Choice<T extends string>({ legend, name, value, options, onPick }: { legend: string; name: string; value: T; options: [T, string][]; onPick: (v: T) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="pb-1 font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, label]) => (
          <label key={v} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-field border border-control px-3 has-checked:border-ink has-checked:bg-selected has-checked:font-semibold">
            <input type="radio" name={name} className="size-4 accent-brand" checked={value === v} onChange={() => onPick(v)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function DisplaySettings({ onReplayWelcome }: { onReplayWelcome: () => void }) {
  const { data, change, error } = usePreferences();
  // Bộ nhớ đệm báo lại chậm một nhịp, ô chọn phải đổi ngay khi bấm.
  const [picked, setPicked] = useState<Preferences>();
  if (!data) return <Loading rows={3} />;
  const now = error ? data : (picked ?? data);
  const set = (patch: Partial<Preferences>) => {
    setPicked({ ...now, ...patch });
    change({ ...now, ...patch });
  };
  return (
    <section aria-labelledby="display" className="grid content-start gap-3 bg-paper p-4">
      <h2 id="display" className="text-section">
        {t("prefs.title")}
      </h2>
      <Choice legend={t("prefs.theme")} name="theme" value={now.theme} onPick={(theme) => set({ theme })} options={[["system", t("prefs.theme.system")], ["light", t("prefs.theme.light")], ["dark", t("prefs.theme.dark")]]} />
      <Choice legend={t("prefs.textSize")} name="size" value={now.textSize} onPick={(textSize) => set({ textSize })} options={[["normal", t("prefs.size.normal")], ["large", t("prefs.size.large")], ["larger", t("prefs.size.larger")]]} />
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={now.easyFont} onChange={(e) => set({ easyFont: e.target.checked })} />
        {t("prefs.easyFont")}
      </label>
      {error && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(error)}
        </p>
      )}
      <Button className="justify-self-start" onClick={onReplayWelcome}>
        {t("welcome.replay")}
      </Button>
    </section>
  );
}
