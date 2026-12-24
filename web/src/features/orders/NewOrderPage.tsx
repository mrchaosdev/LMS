import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router";
import { formatDate, t, todayInVietnam } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { useIdempotencyKey } from "@/shared/lib/idempotency";
import type { CatalogClass, ClassSummary, Order, Organization, OrganizationDetail } from "@/shared/lib/types";
import { Button, buttonClass } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { OrganizationForm } from "@/shared/ui/OrganizationForm";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Field } from "@/shared/ui/Field";
import { PageBand, PageBody } from "@/shared/ui/PageBand";
import { money } from "./common";
import { useIsAdmin, useStaff } from "@/shared/lib/session";
import { RemotePicker } from "@/shared/ui/RemotePicker";

type Choice = { id: string; title: string; note: string; over: boolean };

/** Đăng ký của công ty chuyển sang, để điền sẵn. Mở thẳng địa chỉ thì không có. */
type From = { company: string | null; courseTitle: string; seats: number; reference: string };

const fromClass = (c: ClassSummary): Choice => ({
  id: c.id,
  title: `${c.code}, ${c.title}`,
  note: t("orders.new.classNote", { date: formatDate(c.startsOn), enrolled: c.counts.enrolled, reserved: c.counts.reserved, capacity: c.capacity }),
  over: c.cancelled || c.endsOn < todayInVietnam(),
});

const fromCatalog = (c: CatalogClass): Choice => ({
  id: c.classId,
  title: c.courseTitle,
  note: `${t("orders.dates", { from: formatDate(c.startsOn), to: formatDate(c.endsOn) })}. ${c.venue ?? t("orders.new.online")}. ${t(`orders.new.seats.${c.seats}`)}`,
  over: false,
});

export function NewOrderPage() {
  const staff = useStaff();
  const [params] = useSearchParams();
  const registrationId = params.get("dangky");
  const from = useLocation().state as From | null;
  const navigate = useNavigate();
  const client = useQueryClient();
  const keyFor = useIdempotencyKey();
  const admin = useIsAdmin();
  const wanted = params.get("doanhnghiep");
  const preset = useQuery({
    queryKey: ["organizations", "one", wanted],
    queryFn: ({ signal }) => api<OrganizationDetail>(`/organizations/${wanted}`, { signal }),
    enabled: staff && wanted !== null,
  });
  // `undefined`: chưa chọn tay, lấy doanh nghiệp trên địa chỉ.
  const [picked, setOrg] = useState<Organization | null>();
  const org = picked === undefined ? (preset.data?.active ? preset.data : null) : picked;
  const [adding, setAdding] = useState(false);
  const [cls, setCls] = useState<Choice | null>(null);
  const [seats, setSeats] = useState(from?.seats ? String(from.seats) : "");
  const [price, setPrice] = useState("");
  const [expiresOn, setExpiresOn] = useState("");
  const [checked, setChecked] = useState(false);
  const today = todayInVietnam();

  const n = Number(seats);
  const unit = Number(price);
  const validSeats = Number.isInteger(n) && n >= 1 && n <= 5000;
  const validPrice = price !== "" && Number.isSafeInteger(unit) && unit >= 0;
  const validDate = expiresOn >= today;

  const create = useMutation({
    mutationFn: () => {
      const body = { organizationId: org?.id, classId: cls?.id, seatsTotal: n, unitPriceVnd: unit, expiresOn, ...(registrationId ? { registrationId } : {}) };
      return api<Order>("/orders", { method: "POST", body, idempotencyKey: keyFor(body) });
    },
    onSuccess: (order) => {
      void client.invalidateQueries({ queryKey: ["orders"] });
      void client.invalidateQueries({ queryKey: ["registrations"] });
      void navigate(`/don/${order.id}`, { state: { notice: t("orders.new.done", { number: order.number }) } });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (org && cls && validSeats && validPrice && validDate && !create.isPending) create.mutate();
  };
  const server = create.error instanceof ApiError ? create.error : null;
  const fail = (name: string, bad: boolean, message: string) => (checked && bad ? message : server?.fields[name]);

  const band = <PageBand title={t("orders.create")} lead={from ? t("orders.new.from", { reference: from.reference }) : undefined} back={{ to: "/don", label: t("orders.back") }} />;
  if (!staff)
    return (
      <>
        {band}
        <PageBody>
          <EmptyState title={t("orders.new.denied")} hint={t("orders.new.deniedHint")} action={<Link to="/don" className={buttonClass()}>{t("orders.back")}</Link>} />
        </PageBody>
      </>
    );
  return (
    <>
      {band}
      <PageBody>
        <form className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-8" onSubmit={submit} noValidate>
          {registrationId && !from && <p className="border-l-8 border-signal bg-paper p-3">{t("orders.new.linked")}</p>}
          <RemotePicker<Organization>
            legend={t("orders.new.org")}
            search={t("orders.new.orgSearch")}
            path="/organizations"
            initial={from?.company ?? undefined}
            keep={(o) => o.active}
            title={(o) => o.name}
            note={(o) => (o.taxCode ? t("orders.new.tax", { code: o.taxCode }) : t("orders.new.noTax"))}
            value={org}
            onPick={setOrg}
            error={fail("organizationId", !org, t("orders.new.pickOrg"))}
            empty={t("orders.new.noOrg")}
          />
          {!org && (
            <Button className="-mt-6 justify-self-start" onClick={() => setAdding(true)}>
              {from?.company ? t("orders.new.addNamed", { name: from.company }) : t("orders.new.addOrg")}
            </Button>
          )}
          <RemotePicker<Choice>
            key={admin ? "admin" : "catalog"}
            legend={t("orders.new.class")}
            search={t("orders.new.classSearch")}
            path={admin ? "/classes" : "/catalog/classes"}
            initial={from?.courseTitle}
            adapt={admin ? fromClass : fromCatalog}
            keep={(c) => !c.over}
            title={(c) => c.title}
            note={(c) => c.note}
            value={cls}
            onPick={setCls}
            error={fail("classId", !cls, t("orders.new.pickClass"))}
            empty={t(admin ? "orders.new.noClass" : "orders.new.noCatalogClass")}
          />
          <fieldset className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 sm:grid-cols-3">
            <legend className="mb-2 text-section font-bold">{t("orders.new.terms")}</legend>
            <Field label={t("orders.new.seats")} type="number" inputMode="numeric" min={1} max={5000} value={seats} onChange={(e) => setSeats(e.target.value)} error={fail("seatsTotal", !validSeats, t("orders.new.badSeats"))} />
            <Field label={t("orders.new.price")} inputMode="numeric" maxLength={12} value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))} hint={validPrice ? money(unit) : undefined} error={fail("unitPriceVnd", !validPrice, t("orders.new.badPrice"))} />
            <Field label={t("orders.expiry")} type="date" min={today} value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} hint={t("orders.new.expiryHint")} error={fail("expiresOn", !validDate, t("orders.new.badDate"))} />
          </fieldset>
          <p role="status" className="border-t-2 border-ink pt-3 text-section font-bold break-words">
            {validSeats && validPrice ? t("orders.new.total", { total: money(n * unit), n, price: money(unit) }) : t("orders.new.noTotal")}
          </p>
          {create.error && (
            <div role="alert" className="border-l-8 border-bad bg-paper p-3 font-semibold text-bad">
              <p>{server?.code === "class_full" ? t("orders.new.full") : errorText(create.error)}</p>
            </div>
          )}
          <div className="grid justify-items-start gap-2">
            <Button type="submit" look="cta" disabled={create.isPending}>
              {t("orders.new.submit")}
            </Button>
            <p className="text-table text-muted">{t("orders.new.after")}</p>
          </div>
        </form>
        <Dialog open={adding} onClose={() => setAdding(false)} title={t("org.create")} description={t("orders.new.addHint")}>
          <OrganizationForm
            initialName={from?.company ?? ""}
            submit={t("orders.new.addSubmit")}
            onCancel={() => setAdding(false)}
            onDone={(o) => {
              setOrg(o);
              setAdding(false);
            }}
          />
        </Dialog>
      </PageBody>
    </>
  );
}
