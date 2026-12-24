import type { AnswerBlock, Block, BlockResult } from "@/shared/lesson/types";

/** Bản xem trước chấm tại chỗ bằng đáp án của người soạn, theo đúng luật của máy chủ. */
export function previewGrader(blocks: Block[]): AnswerBlock {
  const tries = new Map<string, number>();
  return async (blockId, choice) => {
    const block = blocks.find((b) => b.id === blockId);
    const n = (tries.get(blockId) ?? 0) + 1;
    tries.set(blockId, n);
    const result: BlockResult = { choice, correct: false, tries: n, explanation: null, feedback: null };
    if (block?.type === "quiz") {
      const right = block.data.options.filter((o) => o.correct).map((o) => o.id);
      result.correct = right.length === choice.length && right.every((id) => choice.includes(id));
      if (result.correct || n >= 2) result.explanation = block.data.explanation || null;
    }
    if (block?.type === "scenario") {
      const picked = block.data.choices.find((c) => c.id === choice[0]);
      result.correct = picked?.best === true;
      result.feedback = picked?.feedback || null;
    }
    // Câu hỏi chen giữa video: mã câu nằm trong khối video.
    const cue = blocks.flatMap((b) => (b.type === "video" ? (b.data.cues ?? []) : [])).find((c) => c.id === blockId);
    if (cue) {
      const right = cue.options.filter((o) => o.correct).map((o) => o.id);
      result.correct = right.length === choice.length && right.every((id) => choice.includes(id));
      if (result.correct || n >= 2) result.explanation = cue.explanation || null;
    }
    return result;
  };
}
