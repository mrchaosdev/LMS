import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { t } from "@/shared/i18n";
import { api, ApiError } from "@/shared/lib/api";
import type { CourseOption } from "@/shared/lib/work";
import { Button } from "@/shared/ui/Button";
import { ErrorLine } from "@/shared/ui/ErrorLine";
import { RemotePicker } from "@/shared/ui/RemotePicker";
import { workspaceKey, type Workspace } from "./types";

/** Khóa phải đạt trước. Mỗi lần thêm hoặc bỏ là lưu ngay. */
export function Requirements({ course }: { course: Workspace }) {
  const client = useQueryClient();
  const [adding, setAdding] = useState(false);
  const save = useMutation({
    mutationFn: (courseIds: string[]) => api<Workspace>(`/courses/${course.id}/requirements`, { method: "PUT", body: { courseIds } }),
    onSuccess: (saved) => {
      client.setQueryData(workspaceKey(course.id), saved);
      setAdding(false);
    },
  });
  const ids = course.requirements.map((r) => r.id);
  const cycle = save.error instanceof ApiError ? save.error.fields.courseIds : undefined;
  return (
    <section className="grid max-w-3xl grid-cols-[minmax(0,1fr)] justify-items-start gap-2">
      <h2 className="text-section font-bold">{t("requires.title")}</h2>
      <p className="text-muted">{t("requires.hint")}</p>
      {ids.length === 0 ? (
        <p>{t("requires.none")}</p>
      ) : (
        <ul className="w-full border-t-2 border-ink">
          {course.requirements.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 border-b border-line bg-paper px-3 py-2">
              <span className="min-w-0 flex-1 basis-48">
                <b className="block break-words">{r.title}</b>
                <span className="text-table text-muted">{r.code}</span>
              </span>
              <Button disabled={save.isPending} aria-label={t("path.removeName", { name: r.title })} onClick={() => save.mutate(ids.filter((x) => x !== r.id))}>
                {t("path.remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ErrorLine error={cycle ? null : save.error} />
      {cycle && (
        <p role="alert" className="font-semibold text-bad">
          {cycle}
        </p>
      )}
      {adding ? (
        <div className="grid w-full gap-2">
          <RemotePicker<CourseOption>
            legend={t("requires.add")}
            search={t("path.findCourse")}
            path="/course-options"
            title={(c) => c.title}
            note={(c) => c.code}
            keep={(c) => c.id !== course.id && !ids.includes(c.id)}
            value={null}
            onPick={(c) => c && !save.isPending && save.mutate([...ids, c.id])}
            empty={t("path.noFound")}
          />
          <Button className="justify-self-start" onClick={() => setAdding(false)}>
            {t("common.close")}
          </Button>
        </div>
      ) : (
        ids.length < 20 && <Button onClick={() => setAdding(true)}>{t("requires.add")}</Button>
      )}
    </section>
  );
}
