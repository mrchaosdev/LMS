import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { formatDate, t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { useIsAdmin } from "@/shared/lib/session";
import { Button, buttonClass } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ExportButton } from "@/shared/ui/ExportButton";
import { Field } from "@/shared/ui/Field";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { ReasonDialog } from "@/shared/ui/ReasonDialog";
import { StatusTag } from "@/shared/ui/StatusTag";
import { Requirements } from "./Requirements";
import { versionKey, workspaceKey, type Version, type VersionSummary, type Workspace } from "./types";

const TONE = { draft: "wait", in_review: "wait", published: "ok", archived: "neutral" } as const;

function OwnerDialog({ course, onClose }: { course: Workspace; onClose: () => void }) {
  const client = useQueryClient();
  const [email, setEmail] = useState("");
  return (
    <ReasonDialog
      title={t("owner.title")}
      submit={t("owner.submit")}
      invalid={!email.includes("@")}
      run={(reason) => api<Workspace>(`/courses/${course.id}/owner`, { method: "PUT", body: { email: email.trim(), reason } })}
      onDone={() => {
        void client.invalidateQueries({ queryKey: workspaceKey(course.id) });
        onClose();
      }}
      onClose={onClose}
    >
      <p>{t("owner.effect")}</p>
      <Field label={t("owner.email")} type="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
    </ReasonDialog>
  );
}

function Confirm({ title, hint, yes, run, onClose }: { title: string; hint: string; yes: string; run: () => Promise<unknown>; onClose: () => void }) {
  const action = useMutation({ mutationFn: run, onSuccess: onClose });
  return (
    <Dialog open onClose={onClose} title={title} description={hint}>
      {action.error && (
        <p role="alert" className="mb-3 font-semibold text-bad">
          {errorText(action.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button look="primary" disabled={action.isPending} onClick={() => action.mutate()}>
          {yes}
        </Button>
        <Button onClick={onClose}>{t("reason.keep")}</Button>
      </div>
    </Dialog>
  );
}

type Asking = { kind: "delete" | "archive"; version: VersionSummary } | null;

export function WorkspacePage() {
  const { courseId = "" } = useParams();
  const client = useQueryClient();
  const navigate = useNavigate();
  const admin = useIsAdmin();
  const [asking, setAsking] = useState<Asking>(null);
  const [owner, setOwner] = useState(false);
  const query = useQuery({ queryKey: workspaceKey(courseId), queryFn: ({ signal }) => api<Workspace>(`/courses/${courseId}`, { signal }) });
  const draft = useMutation({
    mutationFn: () => api<Version>(`/courses/${courseId}/draft`, { method: "POST" }),
    onSuccess: (made) => {
      client.setQueryData(versionKey(made.id), made);
      void client.invalidateQueries({ queryKey: workspaceKey(courseId) });
      void navigate(`/khoa/${courseId}/ban/${made.id}`);
    },
    onError: () => void query.refetch(),
  });
  const course = query.data;
  if (!course) return <PageBody>{query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={6} />}</PageBody>;

  const open = course.versions.find((v) => v.id === course.openVersionId);
  const onlyDraft = course.versions.length === 1;
  const remove = async (version: VersionSummary) => {
    await api(`/course-versions/${version.id}`, { method: "DELETE" });
    client.removeQueries({ queryKey: versionKey(version.id) });
    // Bản đầu tiên chưa xuất bản: máy chủ xóa luôn khóa.
    if (onlyDraft) return navigate("/danh-muc");
    await client.invalidateQueries({ queryKey: workspaceKey(courseId) });
  };
  const archive = async (version: VersionSummary) => {
    await api(`/course-versions/${version.id}/archive`, { method: "POST" });
    await client.invalidateQueries({ queryKey: workspaceKey(courseId) });
  };

  return (
    <>
      <PageBand
        title={course.title}
        lead={course.code}
        back={{ to: "/danh-muc", label: t("crs.back") }}
        meta={
          <div className="flex flex-wrap items-center gap-x-4">
            <p>{course.owner ? t("workspace.owner", { name: course.owner.fullName }) : t("workspace.noOwner")}</p>
            {admin && (
              <button type="button" className="min-h-11 underline underline-offset-4" onClick={() => setOwner(true)}>
                {t("owner.open")}
              </button>
            )}
          </div>
        }
        aside={
          <div className="grid justify-items-start gap-2 lg:justify-items-end">
            {open ? (
              <Link to={`/khoa/${courseId}/ban/${open.id}`} className={buttonClass("cta")}>
                {t(open.status === "draft" ? "workspace.continue" : "workspace.view", { n: open.number })}
              </Link>
            ) : (
              <>
                <Button look="cta" disabled={draft.isPending} onClick={() => draft.mutate()}>
                  {t("workspace.newDraft")}
                </Button>
                <p>{t("workspace.newDraftHint")}</p>
              </>
            )}
            {draft.error && (
              <p role="alert" className="border-l-8 border-signal pl-2 font-semibold">
                {errorText(draft.error)}
              </p>
            )}
          </div>
        }
      />
      <PageBody>
        {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-section font-bold">{t("workspace.versions")}</h2>
          <div className="flex flex-wrap gap-x-4">
            <Link to={`/khoa/${course.id}/cau-hoi`} className="inline-flex min-h-11 items-center underline underline-offset-4">
              {t("exam2.openBank")}
            </Link>
            <Link to={`/danh-muc/${course.id}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
              {t("workspace.listing")}
            </Link>
          </div>
        </div>
        <ol className="border-t-2 border-ink">
          {course.versions.map((v) => (
            <li key={v.id} className="grid grid-cols-[minmax(0,1fr)] gap-3 border-b border-line bg-paper p-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
              <div className="grid min-w-0 gap-1">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-section">{t("crs.version", { n: v.number })}</h3>
                  <StatusTag tone={TONE[v.status]}>{t(`version.status.${v.status}`)}</StatusTag>
                </div>
                <p className="max-w-[70ch] break-words whitespace-pre-line">{v.changes || t("workspace.noChanges")}</p>
                <p className="text-table text-muted">
                  {t("workspace.counts", { lessons: v.lessons, classes: v.runningClasses })}{" "}
                  {v.publishedAt ? t("workspace.published", { date: formatDate(v.publishedAt), name: v.publishedBy ?? "" }) : t("workspace.created", { date: formatDate(v.createdAt) })}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Link to={`/khoa/${courseId}/ban/${v.id}`} className={buttonClass("quiet")} aria-label={t("workspace.openVersion", { n: v.number })}>
                  {t("workspace.open")}
                </Link>
                {v.lessons > 0 && <ExportButton path={`/course-versions/${v.id}/scorm.zip`} fileName={`${course.code}-${v.number}.zip`} label={t("scorm.download")} />}
                {v.status === "draft" && <Button onClick={() => setAsking({ kind: "delete", version: v })}>{t("workspace.delete")}</Button>}
                {/* Bản đang xuất bản mới nhất vẫn để ngừng được, máy chủ chặn khi khóa đang ở danh mục. */}
                {v.status === "published" && <Button onClick={() => setAsking({ kind: "archive", version: v })}>{t("workspace.archive")}</Button>}
              </div>
            </li>
          ))}
        </ol>
        <Requirements course={course} />
      </PageBody>
      {asking?.kind === "delete" && (
        <Confirm
          title={t("workspace.deleteTitle", { n: asking.version.number })}
          hint={t(onlyDraft ? "workspace.deleteCourse" : "workspace.deleteHint")}
          yes={t("workspace.delete")}
          run={() => remove(asking.version)}
          onClose={() => setAsking(null)}
        />
      )}
      {asking?.kind === "archive" && (
        <Confirm
          title={t("workspace.archiveTitle", { n: asking.version.number })}
          hint={t("workspace.archiveHint", { classes: asking.version.runningClasses })}
          yes={t("workspace.archive")}
          run={() => archive(asking.version)}
          onClose={() => setAsking(null)}
        />
      )}
      {owner && <OwnerDialog course={course} onClose={() => setOwner(false)} />}
    </>
  );
}
