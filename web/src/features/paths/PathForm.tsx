import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useBlocker } from "react-router";
import { t } from "@/shared/i18n";
import { api, ApiError } from "@/shared/lib/api";
import type { CourseOption, PathCourse, PathDetail } from "@/shared/lib/work";
import { Button } from "@/shared/ui/Button";
import { Dialog } from "@/shared/ui/Dialog";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { Field } from "@/shared/ui/Field";
import { RemotePicker } from "@/shared/ui/RemotePicker";
import { TextArea } from "@/shared/ui/TextArea";

export function PathForm({ path, onSaved }: { path: PathDetail | null; onSaved: (saved: PathDetail) => void }) {
  const [code, setCode] = useState(path?.code ?? "");
  const [title, setTitle] = useState(path?.title ?? "");
  const [summary, setSummary] = useState(path?.summary ?? "");
  const [courses, setCourses] = useState<PathCourse[]>(path?.courses ?? []);
  // Số hiệu bản đang sửa; giữ nguyên khi người khác đã lưu, để bấm lưu lại là chủ ý ghi đè.
  const [version, setVersion] = useState(path?.rowVersion);
  const [dirty, setDirtyState] = useState(false);
  // Ref đổi ngay, để chuyển trang sau khi lưu không bị hỏi lại.
  const unsaved = useRef(false);
  const setDirty = (value: boolean) => {
    unsaved.current = value;
    setDirtyState(value);
  };
  const blocker = useBlocker(({ currentLocation, nextLocation }) => unsaved.current && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = useMutation({
    mutationFn: () =>
      api<PathDetail>(path ? `/paths/${path.id}` : "/paths", {
        method: path ? "PUT" : "POST",
        body: { ...(path ? { rowVersion: version } : {}), code: code.trim(), title: title.trim(), summary: summary.trim(), courses: courses.map(({ courseId, required }) => ({ courseId, required })) },
      }),
    onSuccess: (saved) => {
      setDirty(false);
      setVersion(saved.rowVersion);
      onSaved(saved);
    },
  });
  const conflict = save.error instanceof ApiError && save.error.title === "conflict";
  const latest = useMutation({
    mutationFn: () => api<PathDetail>(`/paths/${path!.id}`),
    onSuccess: (now) => {
      setVersion(now.rowVersion);
      save.reset();
    },
  });
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
    save.reset();
  };
  const edit = change(setCourses);
  const move = (i: number, by: number) => {
    const next = [...courses];
    const [item] = next.splice(i, 1);
    next.splice(i + by, 0, item!);
    edit(next);
  };
  const fields = save.error instanceof ApiError ? save.error.fields : {};
  const codeOk = /^[A-Z0-9][A-Z0-9-]*$/.test(code.trim()) && code.trim().length >= 2;
  const ready = codeOk && title.trim().length >= 3 && courses.length > 0;
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (ready && !save.isPending) save.mutate();
  };

  return (
    <form className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4" onSubmit={send}>
      <Field label={t("path.code")} hint={t("path.codeHint")} maxLength={40} value={code} error={fields.code ?? (code && !codeOk ? t("path.codeHint") : undefined)} onChange={(e) => change(setCode)(e.target.value.toUpperCase())} />
      <Field label={t("path.title")} maxLength={200} value={title} error={fields.title} onChange={(e) => change(setTitle)(e.target.value)} />
      <TextArea label={t("path.summary")} rows={3} maxLength={2000} value={summary} onChange={(e) => change(setSummary)(e.target.value)} />
      <section className="grid gap-2" aria-label={t("path.courses")}>
        <h2 className="text-section font-bold">{t("path.courses")}</h2>
        {courses.length === 0 ? (
          <p className="text-muted">{t("path.noCourses")}</p>
        ) : (
          <ol className="border-t-2 border-ink">
            {courses.map((c, i) => (
              <li key={c.courseId} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-paper px-3 py-2">
                <b className="w-8 tabular-nums">{i + 1}</b>
                <span className="min-w-0 flex-1 basis-48">
                  <b className="block break-words">{c.title}</b>
                  <span className="text-table text-muted">{c.code}</span>
                </span>
                <label className="flex min-h-11 items-center gap-2">
                  <input type="checkbox" className="size-5 accent-brand" checked={c.required} onChange={(e) => edit(courses.map((x) => (x.courseId === c.courseId ? { ...x, required: e.target.checked } : x)))} />
                  {t("path.required")}
                </label>
                <span className="flex flex-wrap gap-2">
                  <Button disabled={i === 0} aria-label={t("path.upName", { name: c.title })} onClick={() => move(i, -1)}>
                    {t("path.up")}
                  </Button>
                  <Button disabled={i === courses.length - 1} aria-label={t("path.downName", { name: c.title })} onClick={() => move(i, 1)}>
                    {t("path.down")}
                  </Button>
                  <Button aria-label={t("path.removeName", { name: c.title })} onClick={() => edit(courses.filter((x) => x.courseId !== c.courseId))}>
                    {t("path.remove")}
                  </Button>
                </span>
              </li>
            ))}
          </ol>
        )}
      </section>
      {courses.length < 50 && (
        <RemotePicker<CourseOption>
          legend={t("path.add")}
          search={t("path.findCourse")}
          path="/course-options"
          title={(c) => c.title}
          note={(c) => c.code}
          keep={(c) => !courses.some((x) => x.courseId === c.id)}
          value={null}
          onPick={(c) => c && edit([...courses, { courseId: c.id, code: c.code, title: c.title, required: true }])}
          empty={t("path.noFound")}
          error={fields.courses}
        />
      )}
      {conflict && path ? (
        <div className="grid justify-items-start gap-2 border-l-8 border-signal bg-paper p-3">
          <p role="alert" className="font-semibold">
            {t("path.conflict")}
          </p>
          <Button disabled={latest.isPending} onClick={() => latest.mutate()}>
            {t("path.overwrite")}
          </Button>
          <ErrorLine error={latest.error} />
        </div>
      ) : (
        <ErrorLine error={save.error} />
      )}
      <Button type="submit" look="primary" className="justify-self-start" disabled={!ready || save.isPending}>
        {t(path ? "path.save" : "path.create")}
      </Button>
      <p role="status">{save.isSuccess && !dirty ? t("path.saved") : ""}</p>
      <Dialog open={blocker.state === "blocked"} onClose={() => blocker.reset?.()} title={t("leave.title")} description={t("leave.form")}>
        <div className="flex flex-wrap gap-2">
          <Button look="primary" onClick={() => blocker.reset?.()}>
            {t("leave.stay")}
          </Button>
          <Button onClick={() => blocker.proceed?.()}>{t("leave.go")}</Button>
        </div>
      </Dialog>
    </form>
  );
}
