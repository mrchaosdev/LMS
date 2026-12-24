import { t } from "@/shared/i18n";
import { fileSize } from "./format";
import { Quiz, Scenario } from "./Questions";
import { RichText } from "./RichText";
import type { AnswerBlock, Block, BlockResult, LessonAsset } from "./types";

type Props = {
  blocks: Block[];
  assets: Record<string, LessonAsset>;
  answers?: Record<string, BlockResult> | undefined;
  onAnswer: AnswerBlock;
};

function One({ block, assets, answers, onAnswer }: Props & { block: Block }) {
  const asset = (id: string | null) => (id ? assets[id] : undefined);
  const missing = <p className="border border-dashed border-control p-4 text-muted">{t("lessonView.noFile")}</p>;
  if (block.type === "text") return <RichText doc={block.data.doc} />;
  if (block.type === "quiz") return <Quiz block={block} result={answers?.[block.id]} onAnswer={onAnswer} />;
  if (block.type === "scenario") return <Scenario block={block} result={answers?.[block.id]} onAnswer={onAnswer} />;
  if (block.type === "image") {
    const file = asset(block.data.assetId);
    if (!file) return missing;
    return (
      <figure className="grid gap-2">
        <img src={file.url} alt={block.data.decorative ? "" : block.data.alt} className="max-w-full rounded-field" />
        {block.data.caption && <figcaption className="text-table break-words text-muted">{block.data.caption}</figcaption>}
      </figure>
    );
  }
  if (block.type === "video") {
    const file = asset(block.data.assetId);
    const captions = asset(block.data.captionsId);
    if (!file) return missing;
    return (
      <div className="grid gap-2">
        {block.data.title && <h3 className="break-words">{block.data.title}</h3>}
        {/* Máy chủ tệp cho phép CORS đúng origin, nhờ đó phụ đề khác origin chạy được. */}
        <video controls preload="metadata" crossOrigin="anonymous" src={file.url} aria-label={block.data.title || file.fileName} className="w-full rounded-field bg-ink">
          {captions && <track kind="captions" src={captions.url} srcLang="vi" label={t("lessonView.captions")} default />}
        </video>
        {block.data.transcript && (
          <details>
            <summary className="min-h-11 cursor-pointer py-2 font-semibold">{t("lessonView.transcript")}</summary>
            <p className="break-words whitespace-pre-line">{block.data.transcript}</p>
          </details>
        )}
      </div>
    );
  }
  const file = asset(block.data.assetId);
  if (!file) return missing;
  return (
    <a href={file.url} download={file.fileName} className="flex min-h-11 flex-wrap items-center gap-x-3 rounded-field border border-control bg-paper px-4 py-2 hover:bg-surface">
      <b className="min-w-0 break-words underline underline-offset-4">{block.data.label || file.fileName}</b>
      <span className="text-table break-all text-muted">{t("lessonView.download", { name: file.fileName, size: fileSize(file.bytes) })}</span>
    </a>
  );
}

/** Bài tự soạn như người học thấy. Dùng chung cho xem trước và trang học. */
export function LessonBlocks(props: Props) {
  if (props.blocks.length === 0) return <p className="text-muted">{t("lessonView.empty")}</p>;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-8 text-lesson">
      {props.blocks.map((block) => (
        <section key={block.id} id={`khoi-${block.id}`} className="min-w-0">
          <One {...props} block={block} />
        </section>
      ))}
    </div>
  );
}
