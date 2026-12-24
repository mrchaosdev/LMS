import { expect, test, type APIRequestContext } from "@playwright/test";
import { ANSWERS, APP, CLASS, cookie, CRITERION, EXAM, LESSON, session, signedIn } from "./support/app";
import { sql } from "./support/db";

const PEOPLE = Array.from({ length: 24 }, (_, i) => {
  const n = String(i + 1).padStart(2, "0");
  return { n: i + 1, email: `lop24-${n}@example.test`, name: `Học viên Mẫu ${n}`, token: `e2e-lop24-${n}` };
});
const first = PEOPLE[0]!;
// Bốn người bị giữ lại, mỗi người một lý do khác nhau.
const PRACTICAL_FAILED = 21, ABSENT = 22, NO_EXAM = 23, EXAM_FAILED = 24;

test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

let ids: Record<string, string> = {};
const enrollment = (email: string) => ids[email]!;

async function ok(request: APIRequestContext, method: "POST" | "PUT", path: string, token: string, data: unknown) {
  const response = await request.fetch(`${APP}/api${path}`, { method, headers: cookie(token), data });
  expect(response.ok(), `${method} ${path}: ${response.status()} ${await response.text()}`).toBeTruthy();
  return response.json();
}

test("điều phối viên dán danh sách 24 người và ghi danh", async ({ browser }) => {
  const page = await signedIn(browser, "e2e-dieu-phoi");
  await page.goto(`/lop/${CLASS}?tab=ghi-danh`);
  const list = PEOPLE.map((p) => `${p.email}\t${p.name}`);
  await page.getByLabel("Dán danh sách học viên").fill([...list, list[0]].join("\n"));
  await expect(page.getByText("Trùng email với dòng 1")).toBeVisible();
  await page.getByLabel("Dán danh sách học viên").fill(list.join("\n"));
  await page.getByRole("button", { name: "Ghi danh 24 người" }).click();
  await expect(page.getByText("Đã ghi danh thêm 24 người.")).toBeVisible();
  ids = Object.fromEntries(
    sql(`select u.email||'='||e.id from enrollments e join users u on u.id=e.user_id where e.class_id='${CLASS}'`).split("\n").map((l) => l.trim().split("=") as [string, string]),
  );
  expect(Object.keys(ids)).toHaveLength(24);
  // Lớp đã đủ 24 chỗ: người thứ 25 không vào được, cũng không ghi danh nửa chừng.
  const more = await page.request.post(`${APP}/api/classes/${CLASS}/enrollments`, { headers: cookie("e2e-dieu-phoi"), data: { learners: [{ email: "nguoi-25@example.test", fullName: "Người thứ 25" }] } });
  expect(more.status()).toBe(409);
  expect(sql(`select count(*) from enrollments where class_id='${CLASS}'`)).toBe("24");
  for (const p of PEOPLE) session(p.token, p.email);
});

test("một học viên học và thi trên màn hình", async ({ browser }) => {
  const page = await signedIn(browser, first.token);
  await page.goto("/hoc");
  // Lần đầu vào có lời chào; bỏ qua rồi thì mở lại không hiện nữa.
  await page.getByRole("dialog").getByRole("button", { name: "Bỏ qua" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => sql(`select count(*) from user_preferences p join users u on u.id=p.user_id where u.email='${first.email}' and p.welcomed_at is not null`)).toBe("1");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("link", { name: /Học tiếp|Bắt đầu|Học bài/ }).first().click();
  await page.waitForURL(/\/bai\//);
  const lesson = page.frameLocator("iframe").frameLocator("iframe");
  await expect(lesson.locator("#page")).toHaveText("1");
  await lesson.getByRole("button", { name: "Kết thúc bài" }).click();
  await expect.poll(() => sql(`select lesson_status from scorm_states where enrollment_id='${enrollment(first.email)}'`), { timeout: 15_000 }).toBe("completed");

  await page.goto(`/hoc/${enrollment(first.email)}/thi/${EXAM}`);
  await page.getByRole("button", { name: /Bắt đầu tính giờ 45 phút/ }).click();
  await page.waitForURL((url) => /^\/thi\/[0-9a-f-]{36}$/.test(url.pathname));
  const order = await page.evaluate(async () => {
    const r = await fetch(`/api/attempts/${location.pathname.split("/").pop()}`);
    return ((await r.json()) as { questions: { id: string }[] }).questions.map((q) => q.id);
  });
  for (const [i, id] of order.entries()) {
    await expect(page.getByText(`Câu ${i + 1} trong 10`)).toBeVisible();
    for (const letter of ANSWERS[Number(id.slice(-2)) - 1]!) {
      const text = sql(`select o->>'text' from questions, jsonb_array_elements(options) o where id='${id}' and o->>'id'='${letter}'`);
      await page.getByRole("group").getByText(text, { exact: true }).click();
    }
    if (i < 9) await page.getByRole("button", { name: "Câu sau" }).click();
  }
  await page.getByRole("button", { name: "Nộp bài", exact: true }).click();
  await expect(page.getByText("Bạn đã trả lời đủ 10 câu.")).toBeVisible();
  await page.getByRole("button", { name: "Nộp bài và kết thúc" }).click();
  await expect(page.getByText("Được 100 trên 100 điểm.")).toBeVisible();
  // Đáp án đúng không bao giờ xuống trình duyệt.
  const attempt = await page.request.get(`${APP}/api/attempts/${new URL(page.url()).pathname.split("/").pop()}`);
  expect(attempt.status()).toBe(200);
  expect(await attempt.text()).not.toMatch(/answer_?key/i);
});

test("hai mươi ba người còn lại học và thi", async ({ request }) => {
  for (const p of PEOPLE.slice(1)) {
    const e = enrollment(p.email);
    await ok(request, "PUT", `/enrollments/${e}/lessons/${LESSON}/scorm`, p.token, { sequence: 1, lessonStatus: "completed", lessonLocation: "5", suspendData: "", totalSeconds: 60 });
    if (p.n === NO_EXAM) continue;
    const attempt = await ok(request, "POST", `/exams/${EXAM}/attempts`, p.token, { enrollmentId: e });
    for (const q of attempt.questions as { id: string }[]) {
      const right = ANSWERS[Number(q.id.slice(-2)) - 1]!;
      await ok(request, "PUT", `/attempts/${attempt.id}/answers/${q.id}`, p.token, { revision: 1, value: p.n === EXAM_FAILED ? [right[0] === "a" ? "b" : "a"] : right });
    }
    const result = await ok(request, "POST", `/attempts/${attempt.id}/submit`, p.token, undefined);
    expect(result.passed).toBe(p.n !== EXAM_FAILED);
  }
});

test("giảng viên điểm danh, ghi thực hành và hồ sơ", async ({ browser }) => {
  const page = await signedIn(browser, "e2e-giang-vien");
  await page.goto(`/lop/${CLASS}?tab=diem-danh`);
  await expect(page.getByLabel("Buổi học").locator("option")).toHaveCount(3);
  const options = await page.getByLabel("Buổi học").locator("option").evaluateAll((all) => all.map((o) => (o as HTMLOptionElement).value));
  for (const [i, id] of options.entries()) {
    await page.getByLabel("Buổi học").selectOption(id);
    if (i === 1) await page.getByRole("group", { name: PEOPLE[ABSENT - 1]!.name }).getByRole("button", { name: "Vắng" }).click();
    await page.getByRole("button", { name: /Đánh dấu \d+ người chưa ghi là có mặt/ }).click();
    await expect(page.getByText(i === 1 ? "Có mặt 23, vắng 1, chưa ghi 0" : "Có mặt 24, vắng 0, chưa ghi 0")).toBeVisible();
    await expect.poll(() => sql(`select count(*) from attendance where session_id='${id}'`), { timeout: 15_000 }).toBe("24");
  }

  await page.goto(`/lop/${CLASS}`);
  await page.getByLabel("Tìm học viên theo tên hoặc email").fill(first.name);
  await page.getByRole("button", { name: `${first.name}, Thực hành: Còn thiếu` }).click();
  const panel = page.getByRole("complementary", { name: "Bằng chứng đang chọn" });
  await panel.getByRole("button", { name: "Ghi đạt", exact: true }).click();
  await expect(page.getByRole("button", { name: new RegExp(`^${first.name}, Thực hành: Đạt`) })).toBeVisible();
  await expect(panel.getByText("Trần Quốc Bảo")).toBeVisible();

  for (const p of PEOPLE) {
    if (p !== first) await ok(page.request, "POST", `/enrollments/${enrollment(p.email)}/evidence`, "e2e-giang-vien", { criterionId: CRITERION.practical, status: p.n === PRACTICAL_FAILED ? "failed" : "met" });
    await ok(page.request, "POST", `/enrollments/${enrollment(p.email)}/evidence`, "e2e-giang-vien", { criterionId: CRITERION.manual, status: "met" });
  }
});

test("công bố 20 kết quả, giữ lại 4 người và nói vì sao", async ({ browser }) => {
  const page = await signedIn(browser, "e2e-dieu-phoi");
  await page.goto(`/lop/${CLASS}`);
  await page.getByRole("button", { name: "Công bố 20 kết quả" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("4 học viên được giữ lại")).toBeVisible();
  for (const [n, reason] of [[PRACTICAL_FAILED, "Thực hành: không đạt"], [ABSENT, /Chuyên cần: /], [NO_EXAM, "Bài thi: còn thiếu"], [EXAM_FAILED, "Bài thi: không đạt"]] as const)
    await expect(dialog.getByRole("listitem").filter({ hasText: PEOPLE[n - 1]!.name }).getByText(reason).first()).toBeVisible();
  await dialog.getByRole("button", { name: "Công bố 20 kết quả" }).click();
  await expect(page.getByText("Đã công bố 20 kết quả và cấp chứng chỉ. Còn 4 người bị giữ lại.")).toBeVisible();
  expect(sql(`select count(*) from certificates c join enrollments e on e.id=c.enrollment_id where e.class_id='${CLASS}'`)).toBe("20");
  const held = [PRACTICAL_FAILED, ABSENT, NO_EXAM, EXAM_FAILED].map((n) => `'${enrollment(PEOPLE[n - 1]!.email)}'`).join();
  expect(sql(`select count(*) from certificates where enrollment_id in (${held})`)).toBe("0");
});

test("học viên nhận chứng chỉ, khách tra được, người bị giữ lại thì chưa", async ({ browser }) => {
  const page = await signedIn(browser, first.token);
  await page.goto("/chung-chi");
  await expect(page.getByText("Đánh giá viên nội bộ ISO 9001:2015").first()).toBeVisible();
  const code = sql(`select public_code from certificates where enrollment_id='${enrollment(first.email)}'`);

  const guest = await signedIn(browser, "");
  await guest.goto("/tra-chung-chi");
  await guest.getByLabel("Số chứng chỉ").fill(code);
  await guest.getByRole("button", { name: "Tra chứng chỉ" }).click();
  await expect(guest.getByRole("heading", { level: 1 })).toContainText(/hiệu lực/i);
  await expect(guest.getByText(first.name).first()).toBeVisible();
  expect(await guest.content()).not.toContain(first.email);

  const waiting = await signedIn(browser, PEOPLE[NO_EXAM - 1]!.token);
  await waiting.goto("/chung-chi");
  await expect(waiting.getByText("Bạn chưa có chứng chỉ")).toBeVisible();
});
