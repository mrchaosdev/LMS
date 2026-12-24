import { useMutation } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { t, type Key } from "@/shared/i18n";
import { api, ApiError, errorText } from "@/shared/lib/api";
import { useMe } from "@/shared/lib/session";
import { Button } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { TextArea } from "@/shared/ui/TextArea";
import { classLabel, classNote } from "./Offer";
import type { CatalogClass } from "./types";

type Props = { slug: string; classes: CatalogClass[]; classId: string; company: boolean; onDone: (reference: string, email: string) => void };
type Errors = Partial<Record<string, string>>;

const EMPTY = { fullName: "", email: "", phone: "", company: "", seats: "5", note: "", website: "" };

export function RegisterForm({ slug, classes, classId, company, onDone }: Props) {
  const { data: me } = useMe();
  const [typed, setTyped] = useState<Partial<typeof EMPTY>>({});
  const form = { ...EMPTY, fullName: me?.fullName ?? "", email: me?.email ?? "", ...typed };
  const [picked, setPicked] = useState(classId);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const box = useRef<HTMLFormElement>(null);
  // Bấm lại khi mạng chập chờn vẫn là một đăng ký. Đổi nội dung thì là yêu cầu mới.
  const sent = useRef({ key: "", body: "" });

  const send = useMutation({
    mutationFn: (body: object) => {
      const text = JSON.stringify(body);
      if (sent.current.body !== text) sent.current = { key: crypto.randomUUID(), body: text };
      return api<{ reference: string }>("/catalog/registrations", { method: "POST", body, idempotencyKey: sent.current.key });
    },
    onSuccess: ({ reference }) => onDone(reference, form.email.trim()),
    onError: (error) => error instanceof ApiError && show(error.fields),
  });

  function show(found: Errors) {
    setErrors(found);
    if (Object.keys(found).length) requestAnimationFrame(() => box.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
  }
  const set = (name: keyof typeof EMPTY) => (event: { target: { value: string } }) => {
    setTyped((f) => ({ ...f, [name]: event.target.value }));
    setErrors((e) => ({ ...e, [name]: undefined }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const seats = Number(form.seats);
    const found: Errors = {};
    const need = (name: string, ok: boolean) => ok || (found[name] = t(`register.error.${name}` as Key));
    need("fullName", form.fullName.trim() !== "");
    need("email", /^\S+@\S+\.\S+$/.test(form.email.trim()));
    need("phone", form.phone.replace(/\D/g, "").length >= 8);
    if (company) {
      need("company", form.company.trim() !== "");
      need("seats", Number.isInteger(seats) && seats >= 1 && seats <= 5000);
    }
    need("consent", consent);
    show(found);
    if (Object.keys(found).length) return;
    send.mutate({
      courseSlug: slug, classId: picked || null, fullName: form.fullName.trim(), email: form.email.trim(), phone: form.phone.trim(),
      company: company ? form.company.trim() : null, seats: company ? seats : 1, note: form.note.trim(), consent: true, website: form.website,
    });
  };

  const open = classes.filter((c) => c.seats !== "full");
  return (
    <form ref={box} noValidate onSubmit={submit} className="grid gap-6">
      <fieldset>
        <legend className="mb-2 font-semibold">{t("register.class")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {[...open, null].map((c) => {
            const id = c?.classId ?? "";
            return (
              <label key={id} className="flex cursor-pointer gap-3 rounded-field border border-control bg-paper px-3 py-2 has-checked:border-ink has-checked:bg-selected">
                <input type="radio" name="lop" className="mt-1 size-5 flex-none accent-brand" checked={picked === id} onChange={() => setPicked(id)} />
                <span>
                  <b className="block tabular-nums">{c ? classLabel(c) : t("register.undecided")}</b>
                  <span className="text-table">{c ? classNote(c) : t(company ? "register.undecidedCompany" : "register.undecidedNote")}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {company && (
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
          <Field label={t("register.company")} autoComplete="organization" maxLength={300} value={form.company} onChange={set("company")} error={errors.company} />
          <Field label={t("register.seats")} inputMode="numeric" value={form.seats} onChange={set("seats")} error={errors.seats} />
        </div>
      )}
      <Field label={t("register.fullName")} hint={t(company ? "register.contactHint" : "register.nameHint")} autoComplete="name" maxLength={200} value={form.fullName} onChange={set("fullName")} error={errors.fullName} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("register.email")} type="email" autoComplete="email" maxLength={254} value={form.email} onChange={set("email")} error={errors.email} />
        <Field label={t("register.phone")} type="tel" autoComplete="tel" maxLength={20} value={form.phone} onChange={set("phone")} error={errors.phone} />
      </div>
      <TextArea label={t("register.note")} hint={t(company ? "register.noteCompany" : "register.noteHint")} rows={3} maxLength={2000} value={form.note} onChange={set("note")} />
      <div className="absolute -left-[9999px]" aria-hidden="true">
        <input tabIndex={-1} autoComplete="off" name="website" value={form.website} onChange={set("website")} />
      </div>
      <div>
        {errors.consent && (
          <p role="alert" className="text-table font-semibold text-bad">
            {errors.consent}
          </p>
        )}
        <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
          <input
            type="checkbox"
            className="mt-0.5 size-5 flex-none accent-brand"
            aria-invalid={errors.consent ? true : undefined}
            checked={consent}
            onChange={(e) => {
              setConsent(e.target.checked);
              setErrors((x) => ({ ...x, consent: undefined }));
            }}
          />
          {t("register.consent")}
        </label>
      </div>
      {send.error && (
        <p role="alert" className="border-l-8 border-bad pl-4 font-semibold">
          {errorText(send.error)}
        </p>
      )}
      <Button type="submit" look="cta" className="min-h-12 justify-self-start px-8 text-lesson" disabled={send.isPending}>
        {t(send.isPending ? "register.sending" : company ? "register.sendCompany" : "register.send")}
      </Button>
    </form>
  );
}
