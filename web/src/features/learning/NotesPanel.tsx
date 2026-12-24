import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { useList } from "@/shared/lib/useList";
import { Button } from "@/shared/ui/Button";
import { Loading } from "@/shared/ui/Loading";
import { Pager } from "@/shared/ui/Pager";
import { TextArea } from "@/shared/ui/TextArea";
import { NoteItem } from "./NoteItem";
import { notePlace, type Note } from "./notes";
import { hereNow, jumpTo } from "./jump";

export const NOTE_FIELD = "ghi-chu-moi";

/** Ghi chú và đánh dấu của bài: gắn vào chỗ đang đọc hoặc giây video đang xem. */
export function NotesPanel({ enrollmentId, lessonId, canMark }: { enrollmentId: string; lessonId: string; canMark: boolean }) {
  const client = useQueryClient();
  const path = `/enrollments/${enrollmentId}/lessons/${lessonId}/notes`;
  const list = useList<Note>(["notes", enrollmentId, lessonId], path, { prefix: "gc." });
  const [body, setBody] = useState("");
  const add = useMutation({
    mutationFn: (text: string) => {
      const { blockId, atSeconds } = hereNow();
      return api<Note>(path, { method: "POST", body: { body: text, ...(blockId ? { blockId } : {}), ...(atSeconds !== null ? { atSeconds } : {}) } });
    },
    onSuccess: async (_, text) => {
      await client.invalidateQueries({ queryKey: ["notes"] });
      if (text) setBody("");
    },
  });
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (body.trim() && !add.isPending) add.mutate(body.trim());
  };

  return (
    <section aria-label={t("notes.title")} className="grid grid-cols-[minmax(0,1fr)] content-start gap-3 text-body">
      <h2 className="font-bold">{t("notes.title")}</h2>
      <form className="grid gap-2" onSubmit={send}>
        <div id={NOTE_FIELD}>
          <TextArea label={t("notes.add")} hint={t("notes.addHint")} rows={3} maxLength={5000} value={body} onChange={(e) => setBody(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" look="primary" disabled={!body.trim() || add.isPending}>
            {t("notes.save")}
          </Button>
          {canMark && (
            <Button disabled={add.isPending} onClick={() => add.mutate("")}>
              {t("notes.mark")}
            </Button>
          )}
        </div>
        <p role="status" className="text-table">
          {add.isSuccess ? t("notes.saved") : ""}
        </p>
        {(add.error || list.error) && (
          <p role="alert" className="font-semibold text-bad">
            {errorText(add.error ?? list.error)}
          </p>
        )}
      </form>
      {!list.rows ? (
        !list.error && <Loading rows={2} />
      ) : list.rows.length === 0 ? (
        <p className="text-muted">{t("notes.none")}</p>
      ) : (
        <ul className="border-t-2 border-ink">
          {list.rows.map((n) => (
            <NoteItem
              key={n.id}
              note={n}
              place={
                n.blockId || n.atSeconds !== null ? (
                  <button type="button" className="min-h-11 font-semibold underline underline-offset-4" onClick={() => jumpTo(n.blockId, n.atSeconds)}>
                    {notePlace(n)}
                  </button>
                ) : (
                  <span className="font-semibold">{notePlace(n)}</span>
                )
              }
            />
          ))}
        </ul>
      )}
      <Pager list={list} />
    </section>
  );
}
