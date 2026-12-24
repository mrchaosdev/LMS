import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import { t } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { useStaff } from "@/shared/lib/session";
import type { Organization, OrganizationDetail } from "@/shared/lib/types";
import { Button, buttonClass } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Loading } from "@/shared/ui/Loading";
import { OrganizationForm } from "@/shared/ui/OrganizationForm";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { Representatives } from "./Representatives";

const LIST = "/doanh-nghiep-khach";

function ToggleDialog({ org, onClose, onDone }: { org: OrganizationDetail; onClose: () => void; onDone: (next: Organization, notice: string) => void }) {
  const toggle = useMutation({
    mutationFn: () => api<Organization>(`/organizations/${org.id}`, { method: "PUT", body: { name: org.name, taxCode: org.taxCode, active: !org.active } }),
    onSuccess: (next) => onDone(next, t(next.active ? "org.reopened" : "org.stopped", { name: next.name })),
  });
  const kind = org.active ? "stop" : "reopen";
  return (
    <Dialog open onClose={onClose} title={t(`org.${kind}.title`, { name: org.name })} description={t(`org.${kind}.hint`)}>
      {toggle.error && (
        <p role="alert" className="mb-3 font-semibold text-bad">
          {errorText(toggle.error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button look="primary" disabled={toggle.isPending} onClick={() => toggle.mutate()}>
          {t(`org.${kind}`)}
        </Button>
        <Button onClick={onClose}>{t("reason.keep")}</Button>
      </div>
    </Dialog>
  );
}

function Detail({ org }: { org: OrganizationDetail }) {
  const client = useQueryClient();
  const [notice, setNotice] = useState((useLocation().state as { notice?: string } | null)?.notice ?? "");
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const saved = (next: Partial<OrganizationDetail>, message: string) => {
    client.setQueryData<OrganizationDetail>(["organizations", "one", org.id], (old) => old && { ...old, ...next });
    void client.invalidateQueries({ queryKey: ["organizations"] });
    setEditing(false);
    setAsking(false);
    setNotice(message);
  };
  return (
    <>
      <PageBand
        back={{ to: LIST, label: t("org.back") }}
        title={org.name}
        lead={`${org.taxCode ? t("org.taxOf", { code: org.taxCode }) : t("org.noTax")}. ${org.active ? t("org.active") : t("org.inactive")}`}
        meta={
          <p>
            {t("org.orders", { n: org.orders })}, {t("org.learners", { n: org.learners })}
          </p>
        }
        aside={
          <div className="flex flex-wrap gap-2 lg:justify-end">
            {org.active && (
              <Link to={`/don/moi?doanhnghiep=${org.id}`} className={buttonClass("cta")}>
                {t("org.newOrder")}
              </Link>
            )}
            {org.orders > 0 && (
              <Link to={`/don?organizationId=${org.id}`} className={buttonClass()}>
                {t("org.seeOrders", { n: org.orders })}
              </Link>
            )}
          </div>
        }
      />
      <PageBody>
        {!org.active && <p className="border-l-8 border-signal bg-paper p-3 font-semibold">{t("org.stoppedBanner")}</p>}
        <p role="status" className={notice ? "border-l-8 border-ok bg-paper p-3 font-semibold break-words" : "sr-only"}>
          {notice}
        </p>
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-2">
          <section aria-labelledby="info" className="grid grid-cols-[minmax(0,1fr)] gap-3">
            <h2 id="info" className="text-section">
              {t("org.info")}
            </h2>
            {editing ? (
              <div className="bg-paper p-4">
                <OrganizationForm current={org} submit={t("org.save")} onCancel={() => setEditing(false)} onDone={(o) => saved(o, t("org.saved"))} />
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => setEditing(true)}>{t("org.edit")}</Button>
                <Button onClick={() => setAsking(true)}>{t(org.active ? "org.stop" : "org.reopen")}</Button>
              </div>
            )}
          </section>
          <Representatives org={org} onSaved={saved} />
        </div>
      </PageBody>
      {asking && <ToggleDialog org={org} onClose={() => setAsking(false)} onDone={saved} />}
    </>
  );
}

export function OrganizationPage() {
  const { id = "" } = useParams();
  const staff = useStaff();
  const org = useQuery({
    queryKey: ["organizations", "one", id],
    queryFn: ({ signal }) => api<OrganizationDetail>(`/organizations/${id}`, { signal }),
    enabled: staff,
  });
  if (org.data && staff) return <Detail key={id} org={org.data} />;
  const missing = !staff || (org.error instanceof ApiError && (org.error.status === 404 || org.error.status === 403));
  return (
    <>
      <PageBand title={t("nav.organizations")} back={{ to: LIST, label: t("org.back") }} />
      <PageBody>
        {missing ? (
          <EmptyState title={t(staff ? "org.missing" : "org.denied")} hint={t(staff ? "org.missingHint" : "org.deniedHint")} />
        ) : org.error ? (
          <ErrorState error={org.error} onRetry={() => void org.refetch()} />
        ) : (
          <Loading rows={5} />
        )}
      </PageBody>
    </>
  );
}
