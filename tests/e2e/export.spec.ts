import { expect, test, type Page } from "@playwright/test";
import { crc32, deflateSync } from "node:zlib";
import { sql } from "./support/db";
import { HOST, importPackage, lesson, newLesson, signIn } from "./support/scorm";

const headers = { Origin: HOST, Cookie: "__Host-lms=e2e-owner" };
const code = (n: number) => `XUAT-${Date.now().toString(36).toUpperCase()}-${n}`;

/** Ảnh PNG 8x8 dựng tại chỗ, trình duyệt giải mã được thật. */
function png(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const size = Buffer.alloc(4), crc = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, crc]);
  };
  const head = Buffer.from([0, 0, 0, 8, 0, 0, 0, 8, 8, 2, 0, 0, 0]);
  const rows = Buffer.concat(Array.from({ length: 8 }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(24, 120)])));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}
const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

/** Soạn qua API thật: chữ, ảnh, trắc nghiệm phải đúng, tình huống. Trả gói đã xuất. */
async function exported(page: Page, n: number, scope: "lesson" | "version"): Promise<Buffer> {
  const send = async (method: "post" | "put", path: string, data: object) => {
    const r = await page.request[method](`${HOST}/api${path}`, { headers, data });
    expect(r.ok(), `${method} ${path}: ${r.status()}`).toBe(true);
    return r.json();
  };
  const course = await send("post", "/courses", { code: code(n), title: "Khóa xuất gói mẫu" });
  const upload = await page.request.post(`${HOST}/api/courses/${course.id}/assets?kind=image&name=neo.png`, {
    headers: { ...headers, "Content-Type": "application/octet-stream" }, data: png(),
  });
  expect(upload.status()).toBe(201);
  const draft = await send("post", `/course-versions/${course.openVersionId}/lessons`, { chapter: "Tại hiện trường", title: "Móc dây ở điểm neo Ễ Ậ" });
  await send("put", `/lessons/${draft.id}`, {
    rowVersion: draft.rowVersion, title: draft.title, required: true, minutes: 5,
    blocks: [
      { id: "chu", type: "text", data: { doc: { type: "doc", content: [paragraph("Kiểm dây trước khi lên <script>alert(1)</script>.")] } } },
      { id: "anh", type: "image", data: { assetId: (await upload.json()).id, alt: "Điểm neo mẫu", caption: "Trạm số 2" } },
      { id: "hoi", type: "quiz", data: { prompt: "Móc dây vào đâu?", multiple: false, explanation: "Lan can tạm không chịu được lực rơi.", mustPass: true,
        options: [{ id: "a", text: "Lan can tạm", correct: false }, { id: "b", text: "Điểm neo đã kiểm", correct: true }] } },
      { id: "tinh", type: "scenario", data: { situation: "Điểm neo bị gỉ.", question: "Bạn làm gì?",
        choices: [{ id: "a", text: "Dừng và báo", feedback: "Đúng quy trình.", best: true }, { id: "b", text: "Cứ móc vào", feedback: "Neo có thể đứt.", best: false }] } },
    ],
  });
  const path = scope === "lesson" ? `/lessons/${draft.id}` : `/course-versions/${course.openVersionId}`;
  const file = await page.request.get(`${HOST}/api${path}/scorm.zip`, { headers });
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toBe("application/zip");
  return file.body();
}

for (const [n, scope] of (["lesson", "version"] as const).entries()) {
  test(`gói xuất từ ${scope === "lesson" ? "một bài" : "cả bản"} nhập lại, học dở, mở lại và hoàn thành`, async ({ page, browser }) => {
    const imported = await importPackage(page, await exported(page, n, scope));
    expect(imported.status()).toBe(201);
    const { url, enrollment } = newLesson((await imported.json()).id);
    const state = (column: string) => sql(`select ${column} from scorm_states where enrollment_id='${enrollment}'`);

    const first = await browser.newContext();
    await signIn(first, "e2e-learner");
    const a = await first.newPage();
    const dialogs: string[] = [];
    a.on("dialog", (d) => { dialogs.push(d.message()); void d.dismiss(); });
    await a.goto(url);
    await expect(lesson(a).getByRole("heading", { name: "Móc dây ở điểm neo Ễ Ậ" })).toBeVisible();
    await expect(lesson(a).getByText("<script>alert(1)</script>")).toBeVisible();
    const image = lesson(a).getByRole("img", { name: "Điểm neo mẫu" });
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(8);

    const done = lesson(a).getByRole("button", { name: "Hoàn thành bài" });
    const quiz = lesson(a).locator("form").first();
    await expect(done).toBeDisabled();
    await quiz.getByLabel("Lan can tạm").check();
    await quiz.getByRole("button", { name: "Trả lời" }).click();
    await expect(quiz.locator(".verdict.wrong")).toBeVisible();
    await expect(lesson(a).getByText("Lan can tạm không chịu được lực rơi.")).toBeHidden();
    await quiz.getByLabel("Điểm neo đã kiểm").check();
    await quiz.getByRole("button", { name: "Trả lời" }).click();
    await expect(quiz.locator(".verdict.right")).toBeVisible();
    await expect(lesson(a).getByText("Lan can tạm không chịu được lực rơi.")).toBeVisible();
    await expect(done).toBeDisabled();
    await expect.poll(() => state("suspend_data"), { timeout: 15_000 }).toBe('{"0":[1]}');
    expect(state("lesson_status")).toBe("incomplete");
    expect(dialogs).toEqual([]);
    await first.close();

    const second = await browser.newContext();
    await signIn(second, "e2e-learner");
    const b = await second.newPage();
    await b.goto(url);
    await expect(lesson(b).getByLabel("Điểm neo đã kiểm")).toBeChecked();
    const scenario = lesson(b).locator("form").nth(1);
    await scenario.getByLabel("Cứ móc vào").check();
    await scenario.getByRole("button", { name: "Trả lời" }).click();
    await expect(lesson(b).getByText("Neo có thể đứt.")).toBeVisible();
    await lesson(b).getByRole("button", { name: "Hoàn thành bài" }).click();
    await expect.poll(() => state("lesson_status"), { timeout: 15_000 }).toBe("completed");
    await second.close();
  });
}
