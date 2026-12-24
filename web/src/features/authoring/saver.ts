import { api, ApiError, errorText, NetworkError } from "@/shared/lib/api";
import { keepLessonDraft, readLessonDraft } from "@/shared/lib/draft";
import type { Block } from "@/shared/lesson/types";
import type { Asset, LessonDraft } from "./types";

export type Content = { title: string; required: boolean; minutes: number | null; blocks: Block[] | null; scormPackageId?: string };
export type SaveStatus = "clean" | "dirty" | "saving" | "retry" | "invalid" | "conflict" | "locked";
export type Snapshot = {
  lesson: LessonDraft;
  content: Content;
  assets: Record<string, Asset>;
  status: SaveStatus;
  savedAt: string | null;
  problem: string;
  fields: Record<string, string>;
  theirs: LessonDraft | null;
  /** Máy không cho lưu bản nháp: rời trang là mất chữ. */
  unkept: boolean;
  /** Tăng khi nội dung bị thay từ ngoài, để ô soạn chữ vẽ lại. */
  epoch: number;
};

const DELAY = 1500;
const contentOf = (l: LessonDraft): Content => ({ title: l.title, required: l.required, minutes: l.minutes, blocks: l.blocks });
const same = (a: Content, b: Content) => JSON.stringify([a.title, a.required, a.minutes, a.blocks]) === JSON.stringify([b.title, b.required, b.minutes, b.blocks]) && !a.scormPackageId;
const byId = (assets: Asset[]) => Object.fromEntries(assets.map((a) => [a.id, a]));

/**
 * Tự lưu một bài. Sống ngoài React: đổi bài giữa chừng thì việc gửi lại vẫn chạy.
 * Mọi thay đổi được giữ trên máy trước, gửi sau.
 */
export class LessonSaver {
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private flight: Promise<void> | null = null;
  private retries = 0;
  private snap: Snapshot;
  onSaved: (lesson: LessonDraft) => void = () => {};

  constructor(private userId: string, server: LessonDraft) {
    this.snap = { lesson: server, content: contentOf(server), assets: byId(server.assets), status: "clean", savedAt: null, problem: "", fields: {}, theirs: null, unkept: false, epoch: 0 };
    const kept = readLessonDraft<{ rowVersion: number; content: Content }>(userId, server.id);
    if (kept && !same(kept.content, contentOf(server))) {
      const stale = kept.rowVersion !== server.rowVersion;
      this.snap = { ...this.snap, content: kept.content, status: stale ? "conflict" : "dirty", theirs: stale ? server : null };
      if (!stale) this.schedule();
    } else if (kept) keepLessonDraft(userId, server.id, null);
    window.addEventListener("online", this.online);
  }

  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => void this.listeners.delete(notify);
  };
  get = () => this.snap;
  get unsaved() {
    return this.snap.status !== "clean";
  }

  private set(patch: Partial<Snapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((notify) => notify());
  }

  private keep(content: Content) {
    return !keepLessonDraft(this.userId, this.snap.lesson.id, { rowVersion: this.snap.lesson.rowVersion, content });
  }

  private schedule(delay = DELAY) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), delay);
  }

  private online = () => {
    if (this.snap.status === "retry") void this.flush();
  };

  change(update: (content: Content) => Content) {
    const content = update(this.snap.content);
    const { status } = this.snap;
    const held = status === "conflict" || status === "locked";
    this.set({ content, unkept: this.keep(content), status: held || status === "saving" ? status : "dirty", problem: held ? this.snap.problem : "", fields: {} });
    if (!held) this.schedule();
  }

  addAsset(asset: Asset) {
    this.set({ assets: { ...this.snap.assets, [asset.id]: asset } });
  }

  /** Bản mới từ máy chủ: chỉ nhận khi máy này không còn gì chưa lưu. */
  adopt(server: LessonDraft) {
    if (this.unsaved || this.flight || server.rowVersion <= this.snap.lesson.rowVersion) return;
    this.set({ lesson: server, content: contentOf(server), assets: byId(server.assets), epoch: this.snap.epoch + 1 });
  }

  /** Gửi ngay. Xong khi không còn gì để gửi, hoặc khi gửi không được. */
  flush = async (): Promise<void> => {
    clearTimeout(this.timer);
    if (this.flight) {
      await this.flight;
      return this.snap.status === "dirty" ? this.flush() : undefined;
    }
    if (this.snap.status !== "dirty" && this.snap.status !== "retry") return;
    this.flight = this.send().finally(() => (this.flight = null));
    await this.flight;
  };

  private async send() {
    const { lesson, content } = this.snap;
    if (!content.title.trim()) return this.set({ status: "invalid", problem: "title" });
    this.set({ status: "saving" });
    try {
      const saved = await api<LessonDraft>(`/lessons/${lesson.id}`, {
        method: "PUT",
        body: { rowVersion: lesson.rowVersion, ...content, blocks: content.blocks ?? undefined },
      });
      this.accept(saved, content);
    } catch (error) {
      await this.fail(error, content);
    }
  }

  private accept(saved: LessonDraft, sent: Content) {
    this.retries = 0;
    const newer = this.snap.content !== sent;
    const content = newer ? this.snap.content : contentOf(saved);
    // Gói SCORM mới đã nhận thì không gửi lại nữa.
    if (newer && content.scormPackageId === sent.scormPackageId) delete content.scormPackageId;
    this.set({ lesson: saved, content, assets: { ...this.snap.assets, ...byId(saved.assets) }, status: newer ? "dirty" : "clean", savedAt: new Date().toISOString(), problem: "", fields: {}, theirs: null });
    if (newer) {
      this.keep(content);
      this.schedule();
    } else keepLessonDraft(this.userId, saved.id, null);
    this.onSaved(saved);
  }

  private async fail(error: unknown, sent: Content) {
    if (error instanceof NetworkError || (error instanceof ApiError && (error.status >= 500 || error.status === 429))) {
      this.set({ status: "retry", problem: errorText(error) });
      this.schedule(Math.min(30_000, 3000 * 2 ** this.retries++));
      return;
    }
    if (error instanceof ApiError && error.code === "version_locked") return this.set({ status: "locked", problem: errorText(error) });
    if (error instanceof ApiError && error.status === 409) {
      try {
        const theirs = await api<LessonDraft>(`/lessons/${this.snap.lesson.id}`);
        // Máy chủ đã nhận lần trước mà phản hồi bị rớt: không phải xung đột.
        if (same(contentOf(theirs), sent)) return this.accept(theirs, sent);
        return this.set({ status: "conflict", theirs });
      } catch (cause) {
        this.set({ status: "retry", problem: errorText(cause) });
        this.schedule(5000);
        return;
      }
    }
    this.set({ status: "invalid", problem: errorText(error), fields: error instanceof ApiError ? error.fields : {} });
  }

  keepMine() {
    const { theirs, content } = this.snap;
    if (!theirs) return;
    this.set({ lesson: theirs, theirs: null, status: "dirty" });
    this.keep(content);
    void this.flush();
  }

  takeTheirs() {
    const { theirs, epoch, assets } = this.snap;
    if (!theirs) return;
    keepLessonDraft(this.userId, theirs.id, null);
    this.set({ lesson: theirs, content: contentOf(theirs), assets: { ...assets, ...byId(theirs.assets) }, theirs: null, status: "clean", problem: "", epoch: epoch + 1 });
    this.onSaved(theirs);
  }

  /** Bài đã bỏ: quên hẳn. */
  drop() {
    clearTimeout(this.timer);
    keepLessonDraft(this.userId, this.snap.lesson.id, null);
    window.removeEventListener("online", this.online);
    this.set({ status: "clean" });
  }
}
