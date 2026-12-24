import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { sql } from "./support/db";
// @ts-expect-error tệp JavaScript không có kiểu
import { zip, zipFolder } from "./support/zip.mjs";

const HOST = "http://127.0.0.1:5174";
const signIn = (context: BrowserContext, token: string) =>
  context.addCookies([{ name: "__Host-lms", value: token, domain: "127.0.0.1", path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
const importPackage = (page: Page, data: Buffer) =>
  page.request.post(`${HOST}/api/scorm/packages`, { headers: { Origin: HOST, "Content-Type": "application/zip", Cookie: "__Host-lms=e2e-owner" }, data });
const lesson = (page: Page) => page.frameLocator("#lesson").frameLocator("iframe");

/** Mỗi test một lớp và một ghi danh mới, dùng chung gói đã nhập. */
function newLesson(packageId: string) {
  const [course, version, id, klass, enrollment] = Array.from({ length: 5 }, () => randomUUID());
  sql(`begin;
    insert into courses(id,code,title) values ('${course}','${course}','Khóa SCORM mẫu');
    insert into course_versions(id,course_id,number) values ('${version}','${course}',1);
    insert into lessons(id,version_id,chapter,position,title,scorm_package_id) values ('${id}','${version}','1',1,'Bài mẫu','${packageId}');
    update course_versions set status='published',published_at=now() where id='${version}';
    insert into classes(id,version_id,code,title,capacity,starts_on,ends_on) values ('${klass}','${version}','${klass}','Lớp SCORM mẫu',10,current_date,current_date+30);
    insert into enrollments(id,class_id,user_id) values ('${enrollment}','${klass}','10000000-0000-4000-8000-000000000002');
    commit;`);
  return { url: `${HOST}/?enrollment=${enrollment}&lesson=${id}`, enrollment };
}
async function importSample(page: Page): Promise<string> {
  const response = await importPackage(page, zip(zipFolder("tests/fixtures/scorm-sample")));
  expect([200, 201]).toContain(response.status());
  return (await response.json()).id;
}

test("học dở, đóng, mở lại đúng vị trí", async ({ page, browser }) => {
  const { url, enrollment } = newLesson(await importSample(page));
  const first = await browser.newContext();
  await signIn(first, "e2e-learner");
  const a = await first.newPage();
  await a.goto(url);
  await expect(lesson(a).locator("#page")).toHaveText("1");
  await lesson(a).locator("#note").fill("Đánh giá Ễ Ậ Ữ");
  await lesson(a).getByRole("button", { name: "Trang sau" }).click();
  await lesson(a).getByRole("button", { name: "Trang sau" }).click();
  await expect.poll(() => sql(`select lesson_location from scorm_states where enrollment_id='${enrollment}'`), { timeout: 15_000 }).toBe("3");
  await first.close();

  // Trình duyệt khác, không còn bộ nhớ tạm nào.
  const second = await browser.newContext();
  await signIn(second, "e2e-learner");
  const b = await second.newPage();
  await b.goto(url);
  await expect(lesson(b).locator("#page")).toHaveText("3");
  await expect(lesson(b).locator("#note")).toHaveValue("Đánh giá Ễ Ậ Ữ");
  await lesson(b).getByRole("button", { name: "Kết thúc bài" }).click();
  await expect.poll(() => sql(`select lesson_status||'|'||practice_score::int from scorm_states where enrollment_id='${enrollment}'`), { timeout: 15_000 }).toBe("completed|80");
  await second.close();
});

test("đóng ngay sau khi chuyển trang vẫn giữ vị trí", async ({ page, browser }) => {
  const { url, enrollment } = newLesson(await importSample(page));
  const context = await browser.newContext();
  await signIn(context, "e2e-learner");
  const p = await context.newPage();
  await p.goto(url);
  const next = lesson(p).getByRole("button", { name: "Trang sau" });
  await next.click();
  await expect(p.locator("#status")).toHaveText("saved");
  await next.click();
  await expect(lesson(p).locator("#page")).toHaveText("3");
  await p.goto("about:blank");
  await expect.poll(() => sql(`select lesson_location from scorm_states where enrollment_id='${enrollment}'`)).toBe("3");
  await context.close();
});

test("mở ở hai nơi thì bản cũ ngừng ghi", async ({ page, browser }) => {
  const { url, enrollment } = newLesson(await importSample(page));
  const context = await browser.newContext();
  await signIn(context, "e2e-learner");
  const [a, b] = [await context.newPage(), await context.newPage()];
  await a.goto(url);
  // Chờ lần lưu đầu của trang a, để trang b chắc chắn mở sau và nhận số thứ tự mới hơn.
  await expect(a.locator("#status")).toHaveText("saved");
  await b.goto(url);
  const next = (p: Page) => lesson(p).getByRole("button", { name: "Trang sau" });
  await next(b).click();
  await expect(b.locator("#status")).toHaveText("saved");
  await expect(async () => {
    await next(b).click();
    expect(Number(sql(`select sequence from scorm_states where enrollment_id='${enrollment}'`))).toBeGreaterThan(1);
  }).toPass({ timeout: 20_000, intervals: [2000] });
  await next(a).click();
  await expect(a.locator("#status")).toHaveText("elsewhere", { timeout: 15_000 });
  await context.close();
});

test("gói xấu và người không có quyền bị từ chối", async ({ page, browser }) => {
  const bad = await importPackage(page, zip([["index.html", Buffer.from("x")]]));
  expect(bad.status()).toBe(422);
  expect((await bad.json()).code).toBe("package_rejected");
  const learner = await page.request.post(`${HOST}/api/scorm/packages`, { headers: { Origin: HOST, Cookie: "__Host-lms=e2e-learner" }, data: Buffer.from("x") });
  expect(learner.status()).toBe(403);

  const { enrollment, url } = newLesson(await importSample(page));
  const api = `${HOST}/api/enrollments/${enrollment}/lessons/${new URL(url).searchParams.get("lesson")}/scorm`;
  const stranger = await browser.newContext();
  expect((await stranger.request.get(api, { headers: { Cookie: "__Host-lms=e2e-owner" } })).status()).toBe(404);
  const { launchUrl } = await (await stranger.request.get(api, { headers: { Cookie: "__Host-lms=e2e-learner" } })).json();
  expect((await stranger.request.get(launchUrl)).status()).toBe(200);
  expect((await stranger.request.get(launchUrl.replace(/\/p\/\d/, "/p/9"))).status()).toBe(404);
  expect((await stranger.request.get(launchUrl.replace("index.html", "..%2F..%2Fx"))).status()).toBe(404);
  await stranger.close();
});
