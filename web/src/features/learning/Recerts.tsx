import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { formatDate, t, todayInVietnam } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import { buttonClass } from "@/shared/ui/Button";

type Recert = { publicCode: string; courseTitle: string; courseSlug: string | null; expiresOn: string; renewing: boolean };

/** Nhắc chứng chỉ sắp hoặc vừa hết hạn. Không có thì không chiếm chỗ. */
export function Recerts() {
  const query = useQuery({ queryKey: ["recertifications"], queryFn: ({ signal }) => api<Recert[]>("/me/recertifications", { signal }) });
  if (!query.data?.length) return null;
  const today = todayInVietnam();
  return (
    <section aria-labelledby="recert" className="border-l-12 border-signal bg-paper px-4 py-3">
      <h2 id="recert" className="text-section">
        {t("recert.title")}
      </h2>
      <ul>
        {query.data.map((c) => (
          <li key={c.publicCode} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-2 last:border-b-0">
            <p className="min-w-0 flex-1 basis-56 break-words">
              <b>{c.courseTitle}</b>
              <span className="block text-table">{t(c.expiresOn < today ? "recert.expired" : "recert.expiring", { date: formatDate(c.expiresOn) })}</span>
            </p>
            <Link to={`/chung-chi/${encodeURIComponent(c.publicCode)}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
              {t("cert.open")}
            </Link>
            {c.renewing ? (
              <span className="font-semibold text-ok">{t("recert.renewing")}</span>
            ) : (
              c.courseSlug && (
                <Link to={`/khoa-hoc/${c.courseSlug}`} className={buttonClass("primary")}>
                  {t("recert.join")}
                </Link>
              )
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
