import { t } from "@/shared/i18n";
import type { CourseVersion } from "@/shared/lib/types";
import { useList } from "@/shared/lib/useList";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";

export function VersionPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const list = useList<CourseVersion>(["course-versions"], "/course-versions", { filters: ["q"], prefix: "v" });
  return (
    <fieldset className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <legend className="pb-1 font-semibold">{t("cls.new.version")}</legend>
      <SearchField label={t("cls.new.findVersion")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
      {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
      {!list.rows && !list.error && <Loading rows={3} />}
      {list.data?.total === 0 && <p className="font-semibold text-wait">{t(list.filtered ? "cls.new.noMatch" : "cls.new.noVersion")}</p>}
      {list.rows && list.rows.length > 0 && (
        <ListFrame list={list}>
          <div className="max-h-72 overflow-y-auto border-y border-line">
            {list.rows.map((v) => (
              <label key={v.id} className="flex min-h-11 cursor-pointer items-center gap-3 border-b border-line px-2 py-1 has-checked:bg-selected">
                <input type="radio" name="version" required className="size-5 shrink-0 accent-brand" checked={value === v.id} onChange={() => onChange(v.id)} />
                <span className="min-w-0 break-words">
                  <b>{v.courseCode}</b> {t("cls.new.versionOption", { title: v.courseTitle, n: v.number })}
                </span>
              </label>
            ))}
          </div>
        </ListFrame>
      )}
      <Pager list={list} />
    </fieldset>
  );
}
