import { expect, test, type Page } from "@playwright/test";
import { APP, cookie, session, signedIn } from "./support/app";
import { sql } from "./support/db";

const KLASS = "47400000-0000-4000-8000-000000000001";
const TASK = "47300000-0000-4000-8000-000000000001";
/** Người thứ 9 của lớp mẫu, chưa nộp gì. */
const MINE = "47000000-0000-4000-8000-000000000009";
const PAGE = `/hoc/${MINE}/bai-nop/${TASK}`;
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const first = "Yêu cầu: ISO 9001:2015, điều 7.1.5.2. Có một thước cặp quá hạn.";
const second = "Yêu cầu: ISO 9001:2015, điều 7.1.5.2. Bằng chứng: thước cặp TC-07, tổ gia công. Mô tả: thước dùng khi quá hạn hiệu chuẩn.";
const state = (number: number) => sql(`select state||' '||coalesce(points::text,'-')||' '||coalesce(passed::text,'-') from submissions where enrollment_id='${MINE}' and number=${number}`);
const evidence = () => sql(`select v.status from evidence_current v join criteria c on c.id=v.criterion_id where v.enrollment_id='${MINE}' and c.kind='assignment'`);

async function send(page: Page) {
  await page.getByRole("button", { name: "Nộp bài" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Nộp bài" }).click();
  await expect(page.getByText("Đã nộp, đang chờ giảng viên chấm.")).toBeVisible();
}
/** Giảng viên mở bài đang chờ của người học này từ hàng chờ của lớp. */
async function openWaiting(page: Page) {
  await page.goto(`/lop/${KLASS}?tab=bai-nop&state=submitted&q=${encodeURIComponent("Ngô Quang Huy")}`);
  await page.locator('a[href*="/bai-nop/"]').first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Ngô Quang Huy" })).toBeVisible();
}
async function fillScores(page: Page, values: number[]) {
  const boxes = page.locator("input[inputmode=numeric]");
  await expect(boxes).toHaveCount(values.length);
  for (const [i, v] of values.entries()) await boxes.nth(i).fill(String(v));
}

test("nộp bài có tệp, bị trả lại, nộp lại, được chấm, phúc khảo", async ({ browser }) => {
  test.setTimeout(120_000);
  session("e2e-nop-bai", "hoc-vien-9@example.test");
  sql("insert into user_preferences(user_id,welcomed_at) select id,now() from users where email='hoc-vien-9@example.test' on conflict (user_id) do update set welcomed_at=now()");
  const learner = await signedIn(browser, "e2e-nop-bai");
  const teacher = await signedIn(browser, "e2e-giang-vien");

  await learner.goto(PAGE);
  await learner.getByRole("button", { name: "Bắt đầu làm" }).click();
  await learner.getByLabel("Bài làm").fill(first);
  await learner.locator("input[type=file]").setInputFiles({ name: "anh-tem-thuoc.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(learner.getByRole("button", { name: "Bỏ tệp anh-tem-thuoc.pdf" })).toBeVisible();
  await expect.poll(() => sql(`select body from submissions where enrollment_id='${MINE}'`), { timeout: 15_000 }).toBe(first);
  await learner.reload();
  await expect(learner.getByLabel("Bài làm")).toHaveValue(first);
  await send(learner);

  await openWaiting(teacher);
  await expect(teacher.getByText("anh-tem-thuoc.pdf")).toBeVisible();
  await teacher.getByLabel("Lời phê").fill("Ghi thêm mã thước và vị trí.");
  await teacher.getByRole("button", { name: "Trả lại để sửa" }).click();
  await teacher.getByRole("dialog").getByRole("button", { name: /Trả lại/ }).click();
  await expect.poll(() => state(1)).toBe("returned - -");

  await learner.reload();
  await expect(learner.getByText("Ghi thêm mã thước và vị trí.").first()).toBeVisible();
  await learner.getByRole("button", { name: "Nộp lại" }).click();
  await learner.getByLabel("Bài làm").fill(second);
  await expect.poll(() => sql(`select body from submissions where enrollment_id='${MINE}' and number=2`), { timeout: 15_000 }).toBe(second);
  await send(learner);

  await openWaiting(teacher);
  await fillScores(teacher, [2, 2, 2]);
  await teacher.getByLabel("Lời phê").fill("Thiếu thời điểm ghi nhận.");
  await teacher.getByRole("button", { name: "Chốt điểm" }).click();
  await teacher.getByRole("dialog").getByRole("button", { name: "Chốt điểm" }).click();
  await expect.poll(() => state(2)).toBe("graded 6 false");
  expect(evidence()).toBe("failed");

  await learner.reload();
  await expect(learner.getByText("6/10 điểm").first()).toBeVisible();
  await learner.getByRole("button", { name: "Phúc khảo bài nộp" }).first().click();
  await learner.getByRole("dialog").getByLabel("Lý do").fill("Đề không yêu cầu ghi giờ, mong xem lại tiêu chí hai.");
  await learner.getByRole("dialog").getByRole("button", { name: "Gửi yêu cầu" }).click();
  await expect(learner.getByText("Đã gửi yêu cầu.")).toBeVisible();

  const coordinator = await signedIn(browser, "e2e-dieu-phoi");
  await coordinator.goto(`/xu-ly-yeu-cau?kind=assignment&q=${encodeURIComponent("Ngô Quang Huy")}`);
  await coordinator.locator('a[href^="/xu-ly-yeu-cau/"]').first().click();
  await fillScores(coordinator, [2, 4, 2]);
  await coordinator.getByLabel("Trả lời người học").fill("Đồng ý, cộng đủ điểm tiêu chí hai.");
  await coordinator.getByRole("button", { name: "Chấp nhận" }).click();
  await coordinator.getByRole("dialog").getByRole("button", { name: "Chấp nhận" }).click();
  await expect.poll(() => state(2)).toBe("graded 8 true");
  expect(evidence()).toBe("met");
  expect(sql(`select old_points||' '||new_points from grade_changes g join submissions s on s.id=g.submission_id where s.enrollment_id='${MINE}'`)).toBe("6 8");
  await learner.reload();
  await expect(learner.getByText("Bạn đã đạt bài này.")).toBeVisible();
  await learner.goto("/yeu-cau");
  await expect(learner.getByText("Đồng ý, cộng đủ điểm tiêu chí hai.")).toBeVisible();
});

test("bài nộp của ai người đó thấy, nộp rồi thì khóa, không tự chấm", async ({ request }) => {
  session("e2e-nop-khac", "hoc-vien-10@example.test");
  const waiting = "47500000-0000-4000-8000-000000000007";
  const owner = sql("select u.email from submissions s join enrollments e on e.id=s.enrollment_id join users u on u.id=e.user_id where s.id='" + waiting + "'");
  session("e2e-nop-chu", owner);
  const at = `${APP}/api/submissions/${waiting}`;
  const body = { rowVersion: 1, body: "Sửa sau khi nộp" };
  expect((await request.put(at, { headers: cookie("e2e-nop-khac"), data: body })).status()).toBe(404);
  expect((await request.put(at, { headers: cookie("e2e-nop-chu"), data: body })).status()).toBe(409);
  const grade = { outcome: "grade", scores: { "yeu-cau": 3, "bang-chung": 4, "mo-ta": 3 }, feedback: "" };
  expect((await request.post(`${at}/grade`, { headers: cookie("e2e-nop-chu"), data: grade })).status()).toBe(404);
  expect((await request.get(at, { headers: cookie("e2e-dieu-phoi-2") })).status()).toBe(404);
  expect(sql(`select state from submissions where id='${waiting}'`)).toBe("submitted");
});

test("nhận xét chéo không lộ tên người nộp", async ({ browser }) => {
  sql("insert into user_preferences(user_id,welcomed_at) select id,now() from users where email='hoc-vien-1@example.test' on conflict (user_id) do update set welcomed_at=now()");
  const page = await signedIn(browser, "e2e-hoc-vien-1");
  const seen: string[] = [];
  page.on("response", async (r) => { if (r.url().includes("/api/") && r.url().includes("peer")) seen.push(await r.text().catch(() => "")); });
  await page.goto("/nhan-xet");
  await page.locator('a[href^="/nhan-xet/"]').first().click();
  await expect(page.getByLabel("Nhận xét của bạn")).toBeVisible();
  for (const name of ["Vũ Thị Hiền", "Nguyễn Văn Kỳ", "hoc-vien-4", "hoc-vien-5"]) {
    await expect(page.getByText(name)).toHaveCount(0);
    expect(seen.join("\n")).not.toContain(name);
  }
  expect(seen.length).toBeGreaterThan(0);
});
