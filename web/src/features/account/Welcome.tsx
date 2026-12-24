import { useState } from "react";
import { t } from "@/shared/i18n";
import { usePreferences } from "@/shared/lib/prefs";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";

const STEPS = ["next", "lesson", "proof"] as const;

/** Lời chào: ba ý, bỏ qua được. Nội dung theo học viên, người làm việc khác chỉ thấy ý đầu khi họ xem lại. */
export function WelcomeDialog({ name, open, onClose }: { name: string; open: boolean; onClose: () => void }) {
  const [step, setStep] = useState(0);
  const key = STEPS[step]!;
  const last = step === STEPS.length - 1;
  const close = () => {
    setStep(0);
    onClose();
  };
  return (
    <Dialog open={open} onClose={close} title={t("welcome.title", { name })}>
      <div className="grid gap-4">
        <div role="status" className="grid gap-1 border-l-8 border-signal pl-3">
          <p className="text-table text-muted">{t("welcome.step", { n: step + 1, total: STEPS.length })}</p>
          <p className="font-bold">{t(`welcome.${key}.title`)}</p>
          <p>{t(`welcome.${key}.text`)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button look="primary" onClick={() => (last ? close() : setStep(step + 1))}>
            {t(last ? "welcome.done" : "welcome.next")}
          </Button>
          {!last && <Button onClick={close}>{t("welcome.skip")}</Button>}
        </div>
      </div>
    </Dialog>
  );
}

/** Lần đăng nhập đầu của học viên: hiện một lần, đóng là ghi đã xem. */
export function FirstWelcome({ name, learner }: { name: string; learner: boolean }) {
  const { data, change } = usePreferences();
  if (!data || data.welcomed || !learner) return null;
  return <WelcomeDialog name={name} open onClose={() => change({ ...data, welcomed: true })} />;
}
