import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { formatTime, t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { Button } from "@/shared/ui/Button";
import { TextArea } from "@/shared/ui/TextArea";
import { noteKind, type Note } from "./notes";

/** Một ghi chú: chỗ ghi, chữ, sửa và xóa. `place` là nút hoặc đường dẫn tới đúng chỗ. */
export function NoteItem({ note, place }: { note: Note; place: ReactNode }) {
  const client = useQueryClient();
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const refresh = () => client.invalidateQueries({ queryKey: ["notes"] });
  const save = useMutation({
    mutationFn: (body: string) => api(`/notes/${note.id}`, { method: "PUT", body: { body } }),
    onSuccess: async () => {
      await refresh();
      setEditing(null);
    },
  });
  const remove = useMutation({ mutationFn: () => api(`/notes/${note.id}`, { method: "DELETE" }), onSuccess: refresh });
  const error = save.error ?? remove.error;
  return (
    <li className="grid gap-1 border-b border-line py-2">
      <div className="flex flex-wrap items-center gap-x-3">
        {place}
        <span className="text-table text-muted">{formatTime(note.updatedAt)}</span>
      </div>
      {note.fromVersion !== null && <p className="justify-self-start border-l-8 border-signal pl-2 text-table font-semibold">{t("notes.old", { n: note.fromVersion })}</p>}
      {editing === null ? (
        <p className="break-words whitespace-pre-line">{noteKind(note) ?? note.body}</p>
      ) : (
        <TextArea label={t("notes.edit")} rows={3} maxLength={5000} value={editing} onChange={(e) => setEditing(e.target.value)} />
      )}
      {error && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(error)}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4">
        {editing !== null ? (
          <>
            <Button look="primary" disabled={save.isPending || (!editing.trim() && !note.blockId)} onClick={() => save.mutate(editing)}>
              {t("notes.save")}
            </Button>
            <Button onClick={() => setEditing(null)}>{t("common.cancel")}</Button>
          </>
        ) : removing ? (
          <>
            <span>{t("notes.removeAsk")}</span>
            <Button disabled={remove.isPending} onClick={() => remove.mutate()}>
              {t("notes.removeYes")}
            </Button>
            <Button onClick={() => setRemoving(false)}>{t("common.cancel")}</Button>
          </>
        ) : (
          <>
            <button type="button" className="min-h-11 text-table underline underline-offset-4" onClick={() => setEditing(note.body)}>
              {t("notes.editShort")}
            </button>
            <button type="button" className="min-h-11 text-table underline underline-offset-4" onClick={() => setRemoving(true)}>
              {t("notes.remove")}
            </button>
          </>
        )}
      </div>
    </li>
  );
}
