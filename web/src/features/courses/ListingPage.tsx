import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useBlocker, useParams } from "react-router";
import { formatTime, t, type Key } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { Button, buttonClass } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { ErrorState } from "@/shared/ui/ErrorState";
import { Field } from "@/shared/ui/Field";
import { Loading } from "@/shared/ui/Loading";
import { Select } from "@/shared/ui/Select";
import { TextArea } from "@/shared/ui/TextArea";
import { FIELDS, LEVELS, type Listing } from "./types";

const lines = (text: string) => text.split("\n").map((x) => x.trim()).filter(Boolean);
const number = (text: string) => (text.replace(/\D/g, "") ? Number(text.replace(/\D/g, "")) : null);
/** "Đánh giá viên ISO 9001" thành "danh-gia-vien-iso-9001". */
const slugOf = (title: string) =>
  title.normalize("NFD").replace(/\p{M}/gu, "").replace(/\u0111/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const toForm = (l: Listing) => ({
  title: l.title, slug: l.slug ?? slugOf(l.title), field: l.field ?? "", level: l.level ?? "", summary: l.summary,
  outcomes: l.outcomes.join("\n"), audience: l.audience.join("\n"), prerequisites: l.prerequisites.join("\n"),
  hours: l.hours?.toString() ?? "", priceVnd: l.priceVnd?.toString() ?? "", validityMonths: l.validityMonths?.toString() ?? "",
});

function Editor({ listing }: { listing: Listing }) {
  const client = useQueryClient();
  const [base, setBase] = useState(listing);
  const [form, setForm] = useState(() => toForm(listing));
  const [savedAt, setSavedAt] = useState("");
  const box = useRef<HTMLFormElement>(null);
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(base));
  const blocker = useBlocker(dirty);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = useMutation({
    mutationFn: (listed: boolean) =>
      api<Listing>(`/admin/courses/${base.id}/listing`, {
        method: "PUT",
        body: {
          version: base.version, listed, title: form.title.trim(), slug: form.slug.trim(), field: form.field || null, level: form.level || null, summary: form.summary.trim(),
          outcomes: lines(form.outcomes), audience: lines(form.audience), prerequisites: lines(form.prerequisites),
          hours: number(form.hours), priceVnd: number(form.priceVnd), validityMonths: number(form.validityMonths),
        },
      }),
    onSuccess: (next) => {
      setBase(next);
      setForm(toForm(next));
      setSavedAt(new Date().toISOString());
      client.setQueryData(["admin", "listing", next.id], next);
      void client.invalidateQueries({ queryKey: ["admin", "courses"] });
      void client.invalidateQueries({ queryKey: ["catalog"] });
    },
    onError: () => requestAnimationFrame(() => box.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus()),
  });
  const fields = save.error instanceof ApiError ? save.error.fields : {};
  const bind = (name: keyof typeof form) => ({
    value: form[name],
    onChange: (e: { target: { value: string } }) => setForm((f) => ({ ...f, [name]: e.target.value })),
    error: fields[name],
  });
  const pick = (name: "field" | "level", values: readonly string[]) => (
    <div>
      <Select
        label={t(`catalog.by.${name}`)}
        value={form[name]}
        onChange={(e) => setForm((f) => ({ ...f, [name]: e.target.value }))}
        aria-invalid={fields[name] ? true : undefined}
        options={[["", t("crs.unset")], ...values.map((v): [string, string] => [v, t(`catalog.${name}.${v}` as Key)])]}
      />
      {fields[name] && (
        <p role="alert" className="text-table font-semibold text-bad">
          {fields[name]}
        </p>
      )}
    </div>
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    save.mutate(base.listed);
  };
  const price = number(form.priceVnd);

  return (
    <form ref={box} onSubmit={submit} noValidate className="grid grid-cols-[minmax(0,1fr)] items-start gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6">
        <Field label={t("crs.f.title")} maxLength={200} {...bind("title")} />
        <Field label={t("crs.f.slug")} hint={`/khoa-hoc/${form.slug}`} maxLength={120} spellCheck={false} {...bind("slug")} />
        <div className="grid gap-4 sm:grid-cols-2">
          {pick("field", FIELDS)}
          {pick("level", LEVELS)}
        </div>
        <TextArea label={t("crs.f.summary")} hint={t("crs.f.summaryHint", { n: 400 - form.summary.length })} rows={3} maxLength={400} {...bind("summary")} />
        <TextArea label={t("crs.f.outcomes")} hint={t("crs.f.outcomesHint")} rows={6} {...bind("outcomes")} />
        <TextArea label={t("crs.f.audience")} hint={t("crs.f.lineHint")} rows={4} {...bind("audience")} />
        <TextArea label={t("crs.f.prerequisites")} hint={t("crs.f.prerequisitesHint")} rows={3} {...bind("prerequisites")} />
        <div className="grid items-start gap-4 sm:grid-cols-3">
          <Field label={t("crs.f.hours")} inputMode="numeric" {...bind("hours")} />
          <Field label={t("crs.f.price")} inputMode="numeric" hint={price === null ? t("crs.f.priceNone") : new Intl.NumberFormat("vi").format(price)} {...bind("priceVnd")} />
          <Field label={t("crs.f.validity")} inputMode="numeric" hint={t("crs.f.validityHint")} {...bind("validityMonths")} />
        </div>
      </div>
      <aside className="grid gap-3 rounded-dialog bg-paper p-5 max-lg:order-first lg:sticky lg:top-4">
        <p className="font-bold">{t(base.listed ? "crs.isListed" : "crs.isHidden")}</p>
        {base.listed && base.slug && (
          <Link to={`/khoa-hoc/${base.slug}`} className="inline-flex min-h-11 items-center underline underline-offset-4">
            {t("crs.view")}
          </Link>
        )}
        <Button type="submit" look="cta" disabled={save.isPending || !dirty}>
          {t("crs.save")}
        </Button>
        <Button disabled={save.isPending} onClick={() => save.mutate(!base.listed)}>
          {t(base.listed ? "crs.unlist" : dirty ? "crs.saveList" : "crs.list")}
        </Button>
        <p role="status" className="text-table">
          {dirty ? t("crs.dirty") : savedAt ? t("save.saved", { time: formatTime(savedAt) }) : ""}
        </p>
        {save.error && (
          <p role="alert" className="font-semibold text-bad">
            {fields.listed ?? errorText(save.error)}
          </p>
        )}
      </aside>
      <Dialog open={blocker.state === "blocked"} onClose={() => blocker.reset?.()} title={t("crs.leave")} description={t("crs.leaveHint")}>
        <div className="flex flex-wrap gap-3">
          <Button look="primary" onClick={() => blocker.reset?.()}>
            {t("crs.stay")}
          </Button>
          <Button onClick={() => blocker.proceed?.()}>{t("crs.leaveGo")}</Button>
        </div>
      </Dialog>
    </form>
  );
}

export function ListingPage() {
  const { id = "" } = useParams();
  const query = useQuery({ queryKey: ["admin", "listing", id], queryFn: ({ signal }) => api<Listing>(`/admin/courses/${id}/listing`, { signal }), refetchOnWindowFocus: false });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <Link to="/danh-muc" className={buttonClass("quiet", "justify-self-start")}>
        {t("crs.back")}
      </Link>
      {query.data ? <Editor key={id} listing={query.data} /> : query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : <Loading rows={8} />}
    </div>
  );
}
