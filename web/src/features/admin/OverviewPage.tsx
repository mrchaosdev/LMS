import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { Overview } from "@/shared/lib/types";
import { Helmet, type HelmetKind } from "@/shared/ui/art/Helmet";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";

type Task = { key: string; text: string; to: string; go: string; kind: HelmetKind };

function tasks(o: Overview): Task[] {
  const list: Task[] = [];
  if (o.newRegistrations > 0)
    list.push({ key: "reg", kind: "missing", text: t("admin.ov.reg", { n: o.newRegistrations }), to: "/dang-ky-hoc?status=new", go: t("admin.ov.reg.go") });
  if (o.failedJobs > 0)
    list.push({ key: "jobs", kind: "failed", text: t("admin.ov.jobs", { n: o.failedJobs }), to: "/quan-tri/viec-loi", go: t("admin.ov.jobs.go") });
  o.waitingGrading.forEach((c) =>
    list.push({ key: `g${c.classId}`, kind: "missing", text: t("admin.ov.grading", { n: c.count, title: c.classTitle }), to: `/lop/${c.classId}?tab=cham-bai`, go: t("admin.ov.grading.go") }),
  );
  o.readyToRelease.forEach((c) =>
    list.push({ key: `r${c.classId}`, kind: "ready", text: t("admin.ov.release", { n: c.count, title: c.classTitle }), to: `/lop/${c.classId}?state=ready`, go: t("admin.ov.release.go") }),
  );
  return list;
}

export function OverviewPage() {
  const query = useQuery({ queryKey: ["admin", "overview"], queryFn: ({ signal }) => api<Overview>("/admin/overview", { signal }) });
  const o = query.data;
  if (!o) return query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={5} />;
  const todo = tasks(o);
  const facts = [
    ["/lop?status=running", t("admin.ov.running", { n: o.runningClasses })],
    ["/lop?status=upcoming", t("admin.ov.upcoming", { n: o.upcomingClasses })],
    ["/quan-tri?status=active", t("admin.ov.users", { n: o.users })],
    ["/quan-tri?status=disabled", t("admin.ov.disabled", { n: o.disabledUsers })],
    ["/quan-tri/chung-chi?status=valid", t("admin.ov.certs", { n: o.validCertificates })],
  ] as const;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section aria-labelledby="todo">
        {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
        <h2 id="todo" className="border-b-2 border-ink pb-2 text-section">
          {t("admin.ov.todo")}
        </h2>
        {todo.length === 0 && <p className="py-4 text-muted">{t("admin.ov.none")}</p>}
        <ul>
          {todo.map((task) => (
            <li key={task.key}>
              <Link to={task.to} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line bg-paper px-3 py-3 hover:bg-selected">
                <span className="rounded-field bg-brand p-1" aria-hidden="true">
                  <Helmet kind={task.kind} className="w-10" />
                </span>
                <span className="min-w-0 flex-1 basis-56 font-semibold break-words">{task.text}</span>
                <span className="underline underline-offset-4">{task.go}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section aria-labelledby="system">
        <h2 id="system" className="border-b-2 border-ink pb-2 text-section">
          {t("admin.ov.system")}
        </h2>
        <ul>
          {facts.map(([to, text]) => (
            <li key={to} className="border-b border-line">
              <Link to={to} className="flex min-h-11 items-center underline-offset-4 hover:underline">
                {text}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
