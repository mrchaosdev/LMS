import { lazy, Suspense } from "react";
import { t } from "@/shared/i18n";
import type { Block, BlockType } from "@/shared/lesson/types";
import { Field } from "@/shared/ui/Field";
import { Loading } from "@/shared/ui/Loading";
import { TextArea } from "@/shared/ui/TextArea";
import { AssetField } from "./AssetField";
import { QuizFields, ScenarioFields } from "./QuestionFields";
import type { Asset } from "./types";
import { VideoRules } from "./VideoFields";

// Thư viện soạn chữ chỉ tải khi bài có khối chữ.
const TextEditor = lazy(() => import("./TextEditor").then((m) => ({ default: m.TextEditor })));

export function newBlock(type: BlockType): Block {
  const id = crypto.randomUUID();
  const option = () => ({ id: crypto.randomUUID(), text: "" });
  switch (type) {
    case "text":
      return { id, type, data: { doc: { type: "doc", content: [{ type: "paragraph" }] } } };
    case "image":
      return { id, type, data: { assetId: null, alt: "", decorative: false, caption: "" } };
    case "video":
      return { id, type, data: { assetId: null, title: "", captionsId: null, transcript: "", durationSeconds: null, minPercent: null, cues: [] } };
    case "file":
      return { id, type, data: { assetId: null, label: "" } };
    case "quiz":
      return { id, type, data: { prompt: "", multiple: false, explanation: "", mustPass: false, options: [{ ...option(), correct: false }, { ...option(), correct: false }] } };
    case "scenario":
      return { id, type, data: { situation: "", question: "", choices: [{ ...option(), feedback: "", best: false }, { ...option(), feedback: "", best: false }] } };
  }
}

/** Tên tệp bỏ đuôi, làm tên hiển thị ban đầu: máy chủ đòi có tên trước khi gửi duyệt. */
const stem = (asset: Asset) => asset.fileName.replace(/\.[^.]+$/, "").slice(0, 200);

type Props = {
  block: Block;
  label: string;
  courseId: string;
  assets: Record<string, Asset>;
  onChange: (block: Block) => void;
  onAsset: (asset: Asset) => void;
};

export function BlockFields({ block, label, courseId, assets, onChange, onAsset }: Props) {
  const found = (id: string | null) => (id ? assets[id] : undefined);
  const picked = (asset: Asset | null) => {
    if (asset) onAsset(asset);
    return asset?.id ?? null;
  };
  switch (block.type) {
    case "text":
      return (
        <Suspense fallback={<Loading rows={2} />}>
          <TextEditor label={label} doc={block.data.doc} onChange={(doc) => onChange({ ...block, data: { doc } })} />
        </Suspense>
      );
    case "quiz":
      return <QuizFields data={block.data} onChange={(data) => onChange({ ...block, data })} />;
    case "scenario":
      return <ScenarioFields data={block.data} onChange={(data) => onChange({ ...block, data })} />;
    case "image": {
      const set = (patch: Partial<typeof block.data>) => onChange({ ...block, data: { ...block.data, ...patch } });
      return (
        <div className="grid gap-3">
          <AssetField label={t("image.file")} courseId={courseId} kind="image" asset={found(block.data.assetId)} onPick={(a) => set({ assetId: picked(a) })} />
          {!block.data.decorative && <Field label={t("image.alt")} hint={t("image.altHint")} maxLength={500} value={block.data.alt} onChange={(e) => set({ alt: e.target.value })} />}
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={block.data.decorative === true} onChange={(e) => set({ decorative: e.target.checked, ...(e.target.checked ? { alt: "" } : {}) })} />
            {t("image.decorative")}
          </label>
          <Field label={t("image.caption")} maxLength={500} value={block.data.caption} onChange={(e) => set({ caption: e.target.value })} />
        </div>
      );
    }
    case "video": {
      const set = (patch: Partial<typeof block.data>) => onChange({ ...block, data: { ...block.data, ...patch } });
      return (
        <div className="grid gap-3">
          <Field label={t("video.title")} maxLength={200} value={block.data.title} onChange={(e) => set({ title: e.target.value })} />
          <AssetField label={t("video.file")} courseId={courseId} kind="video" asset={found(block.data.assetId)} onPick={(a) => set({ assetId: picked(a), durationSeconds: null, ...(a && !block.data.title ? { title: stem(a) } : {}) })} />
          <AssetField label={t("video.captions")} courseId={courseId} kind="captions" asset={found(block.data.captionsId)} onPick={(a) => set({ captionsId: picked(a) })} />
          <TextArea label={t("video.transcript")} hint={t("video.transcriptHint")} rows={3} maxLength={50000} value={block.data.transcript} onChange={(e) => set({ transcript: e.target.value })} />
          <VideoRules data={block.data} url={found(block.data.assetId)?.url} onChange={set} />
        </div>
      );
    }
    case "file": {
      const set = (patch: Partial<typeof block.data>) => onChange({ ...block, data: { ...block.data, ...patch } });
      return (
        <div className="grid gap-3">
          <AssetField label={t("file.file")} courseId={courseId} kind="document" asset={found(block.data.assetId)} onPick={(a) => set({ assetId: picked(a), ...(a && !block.data.label ? { label: stem(a) } : {}) })} />
          <Field label={t("file.label")} hint={t("file.labelHint")} maxLength={200} value={block.data.label} onChange={(e) => set({ label: e.target.value })} />
        </div>
      );
    }
  }
}
