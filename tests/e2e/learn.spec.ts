import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { APP, cookie, session, signedIn } from "./support/app";
import { sql } from "./support/db";

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const heading = (text: string) => ({ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text }] });
const words = (id: string, text: string) => ({
  id, type: "text",
  data: { doc: { type: "doc", content: [heading(text), ...Array.from({ length: 14 }, (_, i) => paragraph(`${text}, đoạn ${i + 1}. Chữ mẫu để bài đủ dài cho việc cuộn trang.`))] } },
});
const BLOCKS = [
  words("mot", "Kiểm dây trước khi lên"),
  words("hai", "Chọn điểm neo"),
  words("ba", "Khi đang ở trên cao"),
  {
    id: "hoi", type: "quiz",
    data: {
      prompt: "Móc dây vào đâu?", multiple: false, explanation: "Lan can tạm không chịu được lực rơi.", mustPass: true,
      options: [{ id: "a", text: "Lan can tạm", correct: false }, { id: "b", text: "Điểm neo đã kiểm", correct: true }],
    },
  },
  {
    id: "tinh", type: "scenario",
    data: {
      situation: "Điểm neo bị gỉ.", question: "Bạn làm gì?",
      choices: [{ id: "a", text: "Dừng và báo", feedback: "Giám sát sẽ đổi điểm neo.", best: true }, { id: "b", text: "Cứ móc vào", feedback: "Neo có thể đứt.", best: false }],
    },
  },
];

/** Khóa một bài tự soạn, đã xuất bản, có một học viên. */
function newCourse() {
  const [course, version, lesson, klass, enrollment] = Array.from({ length: 5 }, () => randomUUID());
  sql(`begin;
    insert into courses(id,code,title) values ('${course}','${course}','Khóa tự soạn mẫu');
    insert into course_versions(id,course_id,number) values ('${version}','${course}',1);
    insert into lessons(id,version_id,chapter,position,title,blocks) values ('${lesson}','${version}','Trên cao',1,'Móc dây an toàn','${JSON.stringify(BLOCKS)}'::jsonb);
    insert into criteria(version_id,position,label,kind) values ('${version}',1,'Học xong bài','lessons');
    update course_versions set status='published',published_at=now() where id='${version}';
    insert into classes(id,version_id,code,title,capacity,starts_on,ends_on) values ('${klass}','${version}','${klass}','Lớp tự soạn mẫu',10,current_date,current_date+30);
    insert into enrollments(id,class_id,user_id) values ('${enrollment}','${klass}','10000000-0000-4000-8000-000000000002');
    commit;`);
  const progress = (column: string) => sql(`select ${column} from lesson_progress where enrollment_id='${enrollment}'`);
  return { enrollment, api: `${APP}/api/enrollments/${enrollment}/lessons/${lesson}`, progress };
}

// Lời chào lần đầu che trang; kịch bản lớp học đã thử riêng hộp thoại đó.
test.beforeAll(() => {
  sql("insert into user_preferences(user_id,welcomed_at) values ('10000000-0000-4000-8000-000000000002',now()) on conflict (user_id) do update set welcomed_at=now()");
});

test("học dở, mở lại đúng chỗ, phải trả lời đúng mới xong bài", async ({ browser }) => {
  const { enrollment, progress } = newCourse();
  const page = await signedIn(browser, "e2e-learner", { viewport: { width: 360, height: 740 } });
  await page.goto(`/hoc/${enrollment}`);
  await page.getByRole("link", { name: /Móc dây an toàn/ }).first().click();
  await expect(page.getByRole("heading", { name: "Kiểm dây trước khi lên" })).toBeVisible();
  await page.getByRole("heading", { name: "Khi đang ở trên cao" }).evaluate((e) => e.scrollIntoView({ block: "start" }));
  await expect.poll(() => progress("last_block"), { timeout: 15_000 }).toBe("ba");

  // Trình duyệt khác, không còn bộ nhớ tạm.
  const url = page.url();
  await page.context().close();
  const again = await signedIn(browser, "e2e-learner", { viewport: { width: 360, height: 740 } });
  await again.goto(url);
  await expect(again.getByText("Đang mở đúng chỗ bạn đọc dở.")).toBeVisible();
  await expect(again.getByRole("heading", { name: "Khi đang ở trên cao" })).toBeInViewport();

  const finish = again.getByRole("button", { name: "Hoàn thành bài" });
  await expect(finish).toBeDisabled();
  await expect(again.getByText("Còn 2 việc nữa mới hoàn thành được bài")).toBeVisible();
  const answer = async (choice: string, nth: number) => {
    await again.getByLabel(choice).check();
    await again.getByRole("button", { name: "Trả lời", exact: true }).nth(nth).click();
  };
  await answer("Lan can tạm", 0);
  await expect(again.getByText("Chưa đúng. Chọn lại rồi trả lời tiếp.")).toBeVisible();
  await answer("Cứ móc vào", 1);
  await expect(again.getByText("Neo có thể đứt.")).toBeVisible();
  // Tình huống chỉ cần trả lời; câu phải đúng thì vẫn giữ bài lại.
  await expect(again.getByText("Còn 1 việc nữa mới hoàn thành được bài")).toBeVisible();
  await expect(finish).toBeDisabled();
  await answer("Điểm neo đã kiểm", 0);
  await expect(again.getByText("Lan can tạm không chịu được lực rơi.")).toBeVisible();
  await finish.click();
  await expect(again.getByText(/^Đã học xong lúc/)).toBeVisible();
  expect(progress("completed_at is not null")).toBe("t");
  expect(sql(`select status from evidence_current where enrollment_id='${enrollment}'`)).toBe("met");
});

test("mất mạng giữa chừng thì câu trả lời được giữ và tự gửi lại", async ({ browser }) => {
  const { enrollment, progress } = newCourse();
  const page = await signedIn(browser, "e2e-learner");
  await page.goto(`/hoc/${enrollment}`);
  await page.getByRole("link", { name: /Móc dây an toàn/ }).first().click();
  await page.getByLabel("Điểm neo đã kiểm").check();
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Trả lời", exact: true }).first().click();
  await expect(page.getByRole("alert").filter({ hasText: "Mất mạng" })).toBeVisible();
  expect(progress("answers->'hoi'")).toBe("");
  await page.context().setOffline(false);
  await expect(page.getByText("Lan can tạm không chịu được lực rơi.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("alert").filter({ hasText: "Mất mạng" })).toHaveCount(0);
  expect(progress("answers->'hoi'->>'correct'")).toBe("true");
});

test("đáp án không có trong dữ liệu gửi xuống, và máy chủ không tin trình duyệt", async ({ request }) => {
  const { api } = newCourse();
  const headers = cookie("e2e-learner");
  const body = await (await request.get(api, { headers })).text();
  expect(body).toContain("Lan can tạm");
  for (const secret of ["correct", "best", "không chịu được lực rơi", "Neo có thể đứt"]) expect(body, secret).not.toContain(secret);
  expect((await request.post(`${api}/completion`, { headers })).status()).toBe(422);
  const forged = await request.post(`${api}/answers`, { headers, data: { blockId: "hoi", choice: ["a"], correct: true } });
  expect(forged.status()).toBe(422);
  expect((await request.get(api, { headers: cookie("e2e-owner") })).status()).toBe(404);
});

/** Khóa mẫu có video một phút, phải xem 80%. Người thứ 8 chưa làm gì trong lớp này. */
const FILM = { enrollment: "47000000-0000-4000-8000-000000000008", lesson: "47200000-0000-4000-8000-000000000001" };

test("xem video dở, mở lại đúng giây, ghi chú còn nguyên", async ({ browser }) => {
  session("e2e-xem-video", "hoc-vien-8@example.test");
  const url = `/hoc/${FILM.enrollment}/bai/${FILM.lesson}`;
  const at = (p: Awaited<ReturnType<typeof signedIn>>) => p.locator("video").evaluate((v) => (v as HTMLVideoElement).currentTime);
  const saved = () => Number(sql(`select coalesce(max(position_seconds),0) from video_progress where enrollment_id='${FILM.enrollment}'`));

  const page = await signedIn(browser, "e2e-xem-video");
  await page.goto(url);
  await page.getByRole("button", { name: "Tắt tiếng" }).click();
  await page.getByRole("button", { name: "Phát", exact: true }).click();
  await expect.poll(() => at(page), { timeout: 20_000 }).toBeGreaterThan(6);
  await page.getByRole("button", { name: "Tạm dừng" }).click();
  const stopped = await at(page);
  const note = "Hỏi lại thầy về mã thước TC-07";
  await page.getByLabel("Ghi chú mới").fill(note);
  await page.getByRole("button", { name: "Lưu ghi chú" }).click();
  await expect(page.getByText(note)).toBeVisible();
  await expect.poll(saved, { timeout: 15_000 }).toBeGreaterThanOrEqual(Math.floor(stopped) - 1);
  await page.context().close();

  // Máy khác: không còn gì trong trình duyệt.
  const again = await signedIn(browser, "e2e-xem-video", { viewport: { width: 360, height: 740 } });
  await again.goto(url);
  await expect.poll(async () => Math.abs((await at(again)) - stopped), { timeout: 15_000 }).toBeLessThanOrEqual(2);
  await again.goto("/ghi-chu");
  const welcome = again.getByRole("dialog").getByRole("button", { name: "Bỏ qua" });
  await welcome.click();
  await expect(again.getByText(note)).toBeVisible();
  await expect(again.getByText(/Video, 00:0\d/)).toBeVisible();
});

test("tua tới cuối không được tính là đã xem, người khác không đọc được ghi chú", async ({ request }) => {
  session("e2e-tua-video", "hoc-vien-9@example.test");
  const base = `${APP}/api/enrollments/47000000-0000-4000-8000-000000000009/lessons/${FILM.lesson}`;
  const headers = cookie("e2e-tua-video");
  const jump = await request.put(`${base}/videos/video`, { headers, data: { position: 60, ranges: [[0, 60]] } });
  expect(jump.status()).toBe(200);
  expect((await jump.json()).done).toBe(false);
  expect((await request.post(`${base}/completion`, { headers })).status()).toBe(422);
  const made = await request.post(`${base}/notes`, { headers, data: { body: "Chỉ mình tôi đọc" } });
  expect(made.status()).toBe(201);
  const { id } = await made.json();
  for (const other of ["e2e-dieu-phoi", "e2e-hoc-vien-1"]) {
    expect((await request.put(`${APP}/api/notes/${id}`, { headers: cookie(other), data: { body: "sửa" } })).status(), other).toBe(404);
    expect((await request.get(`${base}/notes`, { headers: cookie(other) })).status(), other).toBe(404);
  }
});
