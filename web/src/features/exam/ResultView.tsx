import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { formatTime, t } from "@/shared/i18n";
import type { Result } from "@/shared/lib/types";
import { buttonClass } from "@/shared/ui/Button";

export function ResultView({ result, enrollmentId }: { result: Result; enrollmentId: string | null }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const kind = result.status === "submitted" ? "waiting" : result.passed ? "passed" : "failed";
  const edge = { waiting: "border-signal", passed: "border-ok", failed: "border-bad" }[kind];
  return (
    <div className={`mx-auto grid max-w-2xl justify-items-start gap-3 border-t-12 bg-paper p-6 md:mt-8 md:p-8 ${edge}`}>
      <h1 ref={heading} tabIndex={-1} className="title-display">
        {t(`result.${kind}`)}
      </h1>
      {kind !== "waiting" && <p className="text-section font-bold">{t("result.score", { score: result.score ?? 0, max: result.maxScore ?? 0 })}</p>}
      <p className="max-w-[60ch]">{t(`result.${kind}Hint`)}</p>
      <p className="text-table text-muted">{t("result.at", { time: formatTime(result.submittedAt) })}</p>
      <Link to={enrollmentId ? `/hoc/${encodeURIComponent(enrollmentId)}` : "/hoc"} className={buttonClass("primary")}>
        {t("result.back")}
      </Link>
    </div>
  );
}
