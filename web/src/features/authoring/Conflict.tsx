import { useMutation } from "@tanstack/react-query";
import { t } from "@/shared/i18n";
import { api, errorText } from "@/shared/lib/api";
import { LessonBlocks } from "@/shared/lesson/LessonBlocks";
import { Button } from "@/shared/ui/Button";
import { previewGrader } from "./grade";
import type { Content, LessonSaver, Snapshot } from "./saver";
import type { LessonDraft } from "./types";

function Side({ heading, content, assets }: { heading: string; content: Content; assets: Snapshot["assets"] }) {
  return (
    <section aria-label={heading} className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 border-t-6 border-brand bg-paper p-3">
      <h3 className="text-section font-bold">{heading}</h3>
      <p className="break-words">
        <b>{content.title}</b>
        <span className="block text-table text-muted">
          {content.minutes ? t("editor.minutesShort", { n: content.minutes }) : t("editor.noMinutes")}. {t(content.required ? "editor.required" : "editor.optional")}
        </span>
      </p>
      {content.blocks && <LessonBlocks blocks={content.blocks} assets={assets} onAnswer={previewGrader(content.blocks)} />}
    </section>
  );
}

/** Hai người cùng sửa: cho xem cả hai, người soạn tự chọn. Không tự ghi đè. */
export function Conflict({ saver, snap, onOpen }: { saver: LessonSaver; snap: Snapshot; onOpen: (lessonId: string) => void }) {
  const theirs = snap.theirs!;
  const copy = useMutation({
    mutationFn: async () => {
      const made = await api<LessonDraft>(`/lessons/${theirs.id}/copy`, { method: "POST" });
      const { scormPackageId, blocks, ...rest } = snap.content;
      const title = t("conflict.copyTitle", { title: snap.content.title }).slice(0, 200);
      await api(`/lessons/${made.id}`, { method: "PUT", body: { ...rest, title, rowVersion: made.rowVersion, blocks: blocks ?? undefined, scormPackageId } });
      return made.id;
    },
    onSuccess: (id) => {
      saver.takeTheirs();
      onOpen(id);
    },
  });
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
      <div role="alert" className="border-l-8 border-signal bg-paper p-4">
        <h2 className="text-section font-bold">{t("conflict.title")}</h2>
        <p>{t("conflict.hint")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button look="primary" onClick={() => saver.keepMine()}>
          {t("conflict.keepMine")}
        </Button>
        <Button onClick={() => saver.takeTheirs()}>{t("conflict.takeTheirs")}</Button>
        <Button disabled={copy.isPending} onClick={() => copy.mutate()}>
          {t("conflict.copy")}
        </Button>
      </div>
      {copy.error && (
        <p role="alert" className="font-semibold text-bad">
          {errorText(copy.error)}
        </p>
      )}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-2">
        <Side heading={t("conflict.mine")} content={snap.content} assets={snap.assets} />
        <Side heading={t("conflict.theirs")} content={{ title: theirs.title, required: theirs.required, minutes: theirs.minutes, blocks: theirs.blocks }} assets={{ ...snap.assets, ...Object.fromEntries(theirs.assets.map((a) => [a.id, a])) }} />
      </div>
    </div>
  );
}
