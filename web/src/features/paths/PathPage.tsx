import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { t } from "@/shared/i18n";
import { api } from "@/shared/lib/api";
import type { PathDetail } from "@/shared/lib/work";
import { Button } from "@/shared/ui/Button";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { Learners } from "./Learners";
import { PathForm } from "./PathForm";

const back = () => ({ to: "/quan-ly-lo-trinh", label: t("path.back") });

export function NewPathPage() {
  const navigate = useNavigate();
  const client = useQueryClient();
  return (
    <>
      <PageBand title={t("path.new")} back={back()} />
      <PageBody>
        <PathForm
          path={null}
          onSaved={(saved) => {
            client.setQueryData(["path", saved.id], saved);
            void client.invalidateQueries({ queryKey: ["paths"] });
            void navigate(`/quan-ly-lo-trinh/${saved.id}`);
          }}
        />
      </PageBody>
    </>
  );
}

export function PathPage() {
  const { id = "" } = useParams();
  const client = useQueryClient();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "noi-dung" ? "content" : "learners";
  const query = useQuery({ queryKey: ["path", id], queryFn: ({ signal }) => api<PathDetail>(`/paths/${id}`, { signal }), refetchOnWindowFocus: false });
  const path = query.data;
  const retire = useMutation({
    mutationFn: (retired: boolean) => api<PathDetail>(`/paths/${id}/retired`, { method: "PUT", body: { retired } }),
    onSuccess: (saved) => {
      client.setQueryData(["path", id], saved);
      void client.invalidateQueries({ queryKey: ["paths"] });
    },
  });
  if (!path)
    return (
      <>
        <PageBand title={t("nav.pathAdmin")} back={back()} />
        <PageBody>{query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={5} />}</PageBody>
      </>
    );
  return (
    <>
      <PageBand
        title={path.title}
        lead={path.code}
        back={back()}
        meta={
          <>
            <p>{t("path.counts", { courses: path.courses.length, learners: path.learners })}</p>
            {path.retired && <p className="font-bold">{t("path.retiredNote")}</p>}
          </>
        }
        aside={
          path.canEdit && (
            <Button className="justify-self-start lg:justify-self-end" disabled={retire.isPending} onClick={() => retire.mutate(!path.retired)}>
              {t(path.retired ? "path.restore" : "path.retire")}
            </Button>
          )
        }
      />
      <PageBody>
        <ErrorLine error={retire.error} />
        <div className="flex flex-wrap gap-2">
          {(["learners", "content"] as const).map((key) => (
            <Button key={key} look={tab === key ? "primary" : "quiet"} aria-pressed={tab === key} onClick={() => setParams(key === "content" ? { tab: "noi-dung" } : {})}>
              {t(`path.tab.${key}`)}
            </Button>
          ))}
        </div>
        {tab === "learners" ? (
          <Learners path={path} />
        ) : path.canEdit ? (
          <PathForm key={path.id} path={path} onSaved={(saved) => client.setQueryData(["path", id], saved)} />
        ) : (
          <ol className="max-w-3xl border-t-2 border-ink">
            {path.courses.map((c, i) => (
              <li key={c.courseId} className="border-b border-line bg-paper px-4 py-3 break-words">
                {i + 1}. <b>{c.title}</b> ({c.code}){c.required ? `. ${t("path.required")}` : ""}
              </li>
            ))}
          </ol>
        )}
      </PageBody>
    </>
  );
}
