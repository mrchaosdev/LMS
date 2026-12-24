import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { formatTime, t } from "@/shared/i18n";
import type { Result } from "@/shared/lib/types";
import { buttonClass } from "@/shared/ui/Button";

export function ResultView({ result, enrollmentId }: { result: Result; enrollmentId: string | null }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const kind = result.status === "submitted" ? "waiting" : result.score == null ? "hidden" : result.passed ? "passed" : "failed";
  const edge = { waiting: "border-signal", hidden: "border-signal", passed: "border-ok", failed: "border-bad" }[kind];
  return (
    <div className={`mx-auto grid max-w-2xl justify-items-start gap-3 border-t-12 bg-paper p-6 md:mt-8 md:p-8 ${edge}`}>
      <h1 ref={heading} tabIndex={-1} className="title-display">
        {t(`result.${kind}`)}
      </h1>
      {result.score != null && <p className="text-section font-bold">{t("result.score", { score: result.score, max: result.maxScore ?? 0 })}</p>}
      <p className="max-w-[60ch]">{t(`result.${kind}Hint`)}</p>
      {result.topics && result.topics.length > 1 && (
        <section className="grid w-full gap-1">
          <h2 className="font-bold">{t("result.topics")}</h2>
          <ul className="border-t-2 border-ink">
            {result.topics.map((x) => (
              <li key={x.topic} className="flex flex-wrap justify-between gap-x-4 border-b border-line py-2">
                <span className="min-w-0 break-words">{x.topic}</span>
                <span className="font-semibold tabular-nums">{t("result.topic", { points: x.points, max: x.maxPoints })}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-table text-muted">{t("result.at", { time: formatTime(result.submittedAt) })}</p>
      <Link to={enrollmentId ? `/hoc/${encodeURIComponent(enrollmentId)}` : "/hoc"} className={buttonClass("primary")}>
        {t("result.back")}
      </Link>
    </div>
  );
}
