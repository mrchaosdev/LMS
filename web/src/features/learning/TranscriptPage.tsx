import { Link } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import { useList } from "@/shared/lib/useList";
import { DataTable } from "@/shared/ui/DataTable";
import { ExportButton } from "@/shared/ui/ExportButton";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";

type Item = {
  enrollmentId: string; courseTitle: string; classCode: string; classTitle: string; organization: string | null; startedOn: string;
  state: "studying" | "passed" | "failed" | "withdrawn" | "expired"; releasedAt: string | null; hours: number | null;
  certificate: { publicCode: string; status: "valid" | "withdrawn" | "replaced"; expiresOn: string | null } | null;
};
type Totals = { courses: number; passed: number; hours: number; validCertificates: number };

export function TranscriptPage() {
  const list = useList<Item>(["transcript"], "/me/transcript", { filters: ["q"] });
  const totals = (list.data as { totals?: Totals } | undefined)?.totals;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {totals && (
        <dl className="grid grid-cols-2 border-y-2 border-ink bg-paper lg:grid-cols-4">
          {(["courses", "passed", "hours", "validCertificates"] as const).map((k) => (
            <div key={k} className="flex min-w-0 flex-col-reverse px-2 py-3 wrap-anywhere sm:px-4">
              <dt className="text-table text-muted">{t(`transcript.total.${k}`)}</dt>
              <dd className="title-page tabular-nums">{totals[k]}</dd>
            </div>
          ))}
        </dl>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <SearchField label={t("transcript.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
        </div>
        <ExportButton path="/me/transcript.xlsx" fileName="ho-so-hoc-tap.xlsx" />
      </div>
      <ListFrame list={list}>
          <DataTable
            label={t("nav.transcript")}
            rows={list.rows}
            error={list.error}
            onRetry={list.refetch}
            empty={{ title: t(list.filtered ? "list.none" : "transcript.empty") }}
            rowKey={(r) => r.enrollmentId}
            columns={[
              {
                key: "course",
                header: t("transcript.course"),
                cell: (r) => (
                  <span className="grid">
                    <Link to={`/hoc/${r.enrollmentId}`} className="inline-flex min-h-11 items-center font-semibold break-words underline underline-offset-4">
                      {r.courseTitle}
                    </Link>
                    <span className="text-table text-muted">
                      {r.classCode}
                      {r.organization ? `. ${r.organization}` : ""}
                    </span>
                  </span>
                ),
              },
              { key: "started", header: t("transcript.started"), cell: (r) => formatDate(r.startedOn) },
              {
                key: "state",
                header: t("transcript.state"),
                cell: (r) => (
                  <span className="grid">
                    <b className={r.state === "passed" ? "text-ok" : r.state === "failed" ? "text-bad" : ""}>{t(`transcript.state.${r.state}`)}</b>
                    {r.releasedAt && <span className="text-table text-muted">{formatDate(r.releasedAt)}</span>}
                  </span>
                ),
              },
              { key: "hours", header: t("transcript.hours"), cell: (r) => r.hours ?? "" },
              {
                key: "cert",
                header: t("transcript.cert"),
                cell: (r) =>
                  r.certificate && (
                    <span className="grid">
                      <Link to={`/chung-chi/${encodeURIComponent(r.certificate.publicCode)}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
                        {t(`cert.${r.certificate.status}`)}
                      </Link>
                      <span className="text-table text-muted">{r.certificate.expiresOn ? t("cert.until", { date: formatDate(r.certificate.expiresOn) }) : t("cert.forever")}</span>
                    </span>
                  ),
              },
            ]}
          />
      </ListFrame>
      <Pager list={list} />
    </div>
  );
}
