import { Link } from "react-router";
import { t } from "@/shared/i18n";
import { useList } from "@/shared/lib/useList";
import { EmptyState } from "@/shared/ui/EmptyState";
import { ErrorState } from "@/shared/ui/ErrorState";
import { ListFrame } from "@/shared/ui/ListFrame";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { SearchField } from "@/shared/ui/SearchField";
import { Select } from "@/shared/ui/Select";
import { NoteItem } from "./NoteItem";
import { notePlace, type Note } from "./notes";

const whereTo = (n: Note) => {
  const query = new URLSearchParams();
  if (n.blockId) query.set("khoi", n.blockId);
  if (n.atSeconds !== null) query.set("giay", String(n.atSeconds));
  return `/hoc/${n.enrollmentId}/bai/${n.lessonId}${query.size ? `?${query}` : ""}`;
};

export function NotesPage() {
  const list = useList<Note>(["notes", "mine"], "/me/notes", { filters: ["q", "courseId"] });
  // Danh sách khóa để lọc lấy từ chính các ghi chú đang thấy.
  const courses = new Map((list.rows ?? []).flatMap((n) => (n.courseId ? [[n.courseId, n.courseTitle] as const] : [])));
  const chosen = list.value("courseId");
  if (chosen && !courses.has(chosen)) courses.set(chosen, list.rows?.[0]?.courseTitle ?? chosen);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <SearchField label={t("notes.search")} value={list.value("q")} onSearch={(q) => list.setFilter({ q })} />
        </div>
        {courses.size > 0 && (
          <div className="min-w-0 basis-64">
            <Select label={t("notes.course")} value={chosen} onChange={(e) => list.setFilter({ courseId: e.target.value })} options={[["", t("notes.allCourses")], ...courses]} />
          </div>
        )}
      </div>
      {list.error ? <ErrorState error={list.error} onRetry={list.refetch} /> : null}
      {!list.rows ? (
        !list.error && <Loading />
      ) : list.total === 0 ? (
        <EmptyState title={t(list.filtered ? "list.none" : "notes.empty")} {...(list.filtered ? {} : { hint: t("notes.emptyHint") })} />
      ) : (
        <ListFrame list={list}>
          <ul className="border-t-2 border-ink">
            {list.rows.map((n) => (
              <NoteItem
                key={n.id}
                note={n}
                place={
                  <span className="min-w-0 break-words">
                    {n.enrollmentId ? (
                      <Link to={whereTo(n)} className="inline-flex min-h-11 items-center font-bold underline underline-offset-4">
                        {n.lessonTitle}. {notePlace(n)}
                      </Link>
                    ) : (
                      <span className="font-bold">
                        {n.lessonTitle}. {notePlace(n)}
                      </span>
                    )}
                    <span className="block text-table text-muted">{n.courseTitle}</span>
                  </span>
                }
              />
            ))}
          </ul>
        </ListFrame>
      )}
      <Pager list={list} />
    </div>
  );
}
