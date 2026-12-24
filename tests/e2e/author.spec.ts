import { expect, test, type Page } from "@playwright/test";
import { APP, cookie, signedIn } from "./support/app";
import { sql } from "./support/db";

const COURSE = "46100000-0000-4000-8000-000000000001";
const VERSION = "46200000-0000-4000-8000-000000000001";
const DESK = `/khoa/${COURSE}/ban/${VERSION}`;
const version = (column: string) => sql(`select ${column} from course_versions where id='${VERSION}'`);
const dialog = (page: Page) => page.getByRole("dialog");
const section = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function submit(page: Page, changes: string) {
  await page.goto(`${DESK}?tab=kiem`);
  await section(page, "Gửi duyệt").click();
  await dialog(page).getByLabel("Điều mới trong bản này").fill(changes);
  await dialog(page).getByRole("button", { name: "Gửi đi duyệt" }).click();
  await expect(dialog(page)).toBeHidden();
  await expect.poll(() => version("status")).toBe("in_review");
}

test("soạn, gửi duyệt, trả lại, sửa rồi xuất bản", async ({ browser }) => {
  test.setTimeout(120_000);
  const owner = await signedIn(browser, "e2e-owner");
  const reviewer = await signedIn(browser, "e2e-nguoi-duyet");

  // Chương và bài đầu tiên.
  await owner.goto(DESK);
  await owner.getByLabel("Tên chương").or(owner.getByRole("button", { name: "Thêm chương" })).first().waitFor();
  if (!(await owner.getByLabel("Tên chương").isVisible())) await owner.getByRole("button", { name: "Thêm chương" }).click();
  await owner.getByLabel("Tên chương").fill("Trước khi lên cao");
  await owner.getByRole("navigation", { name: "Mục lục" }).getByLabel("Tên bài").fill("Móc dây an toàn");
  await owner.getByRole("button", { name: "Thêm chương" }).last().click();
  const add = owner.getByRole("group", { name: "Thêm khối" }).last();
  await add.getByRole("button", { name: "Chữ" }).click();
  await owner.getByRole("textbox", { name: /: Chữ$/ }).click();
  await owner.keyboard.type("Kiểm dây trước khi lên.");
  await add.getByRole("button", { name: "Trắc nghiệm" }).click();
  const quiz = owner.getByRole("article", { name: /: Trắc nghiệm$/ });
  await quiz.getByLabel("Câu hỏi", { exact: true }).fill("Móc dây vào đâu?");
  await quiz.getByLabel("Đáp án 1", { exact: true }).fill("Điểm neo đã kiểm");
  await quiz.getByLabel("Đáp án 2", { exact: true }).fill("Lan can tạm");
  await quiz.getByLabel("Đúng", { exact: true }).first().check();

  // Tự lưu, tải lại trang vẫn còn.
  const saved = () => sql(`select blocks->0->'data'->'doc'->'content'->0->'content'->0->>'text' || '|' || (blocks->1->'data'->'options'->0->>'correct') from lessons where version_id='${VERSION}'`);
  await expect.poll(saved, { timeout: 15_000 }).toBe("Kiểm dây trước khi lên.|true");
  await owner.reload();
  await expect(owner.getByRole("textbox", { name: /: Chữ$/ })).toHaveText("Kiểm dây trước khi lên.");

  // Thiếu điều kiện thì chưa gửi được.
  await owner.goto(`${DESK}?tab=kiem`);
  await expect(owner.getByText("Chưa đặt điều kiện đạt")).toBeVisible();
  await expect(section(owner, "Gửi duyệt")).toBeDisabled();

  // Câu hỏi, bài thi, điều kiện.
  await owner.goto(`/khoa/${COURSE}/cau-hoi`);
  await owner.getByRole("button", { name: "Thêm câu hỏi" }).first().click();
  await dialog(owner).getByLabel("Nội dung câu hỏi").fill("Độ cao nào phải dùng dây an toàn?");
  await dialog(owner).getByLabel("Chủ đề").fill("Làm việc trên cao");
  await dialog(owner).getByLabel("Đáp án 1", { exact: true }).fill("Từ 2 mét");
  await dialog(owner).getByLabel("Đáp án 2", { exact: true }).fill("Từ 5 mét");
  await dialog(owner).getByRole("radio").first().check();
  await dialog(owner).getByRole("button", { name: "Thêm vào ngân hàng" }).click();
  await expect(dialog(owner)).toBeHidden();

  await owner.goto(`${DESK}?tab=bai-thi`);
  await owner.getByLabel("Tên bài thi mới").fill("Bài thi cuối khóa");
  await owner.getByRole("button", { name: "Thêm bài thi" }).click();
  await owner.getByRole("button", { name: "Thêm vào đề" }).click();
  await owner.getByRole("button", { name: "Lưu đề" }).click();
  await expect(owner.getByText("Đã lưu đề")).toBeVisible();

  await owner.goto(`${DESK}?tab=dieu-kien`);
  await owner.getByRole("button", { name: "Thêm điều kiện" }).click();
  await owner.getByRole("button", { name: "Thêm điều kiện" }).click();
  await owner.getByLabel("Cách tính").nth(1).selectOption("exam");
  await owner.getByLabel("Tên điều kiện 2").fill("Đạt bài thi cuối khóa");
  await owner.getByLabel("Bài thi nào").selectOption({ label: "Bài thi cuối khóa" });
  await owner.getByRole("button", { name: "Lưu điều kiện" }).click();
  await expect(owner.getByText("Đã lưu điều kiện")).toBeVisible();

  await submit(owner, "Bản đầu tiên.");
  // Đang chờ duyệt thì khóa sửa, kể cả gọi thẳng API.
  const lesson = sql(`select id||'|'||row_version from lessons where version_id='${VERSION}'`).split("|");
  const edit = await owner.request.put(`${APP}/api/lessons/${lesson[0]}`, {
    headers: cookie("e2e-owner"), data: { rowVersion: Number(lesson[1]), title: "Sửa lén", required: true, minutes: null, blocks: [] },
  });
  expect(edit.status()).toBe(409);
  expect((await edit.json()).code).toBe("version_locked");
  const own = await owner.request.post(`${APP}/api/course-versions/${VERSION}/review`, { headers: cookie("e2e-owner"), data: { decision: "publish" } });
  expect(own.status(), "người gửi không tự duyệt").toBe(403);

  // Người duyệt trả lại kèm lời nhắn.
  await reviewer.goto("/duyet");
  await reviewer.getByRole("link", { name: /An toàn khi làm việc trên cao/ }).first().click();
  await reviewer.getByRole("button", { name: "Trả lại để sửa" }).click();
  await dialog(reviewer).getByLabel("Cần sửa gì").fill("Thêm thời lượng cho bài đầu.");
  await dialog(reviewer).getByRole("button", { name: "Trả lại bản 1" }).click();
  await expect(reviewer.getByText(/^Đã trả lại An toàn khi làm việc trên cao/)).toBeVisible();
  expect(version("status")).toBe("draft");

  // Người soạn xử lý góp ý rồi gửi lại.
  await owner.goto(DESK);
  await owner.getByLabel("Thời lượng, phút").fill("10");
  await expect.poll(() => sql(`select minutes from lessons where version_id='${VERSION}'`), { timeout: 15_000 }).toBe("10");
  await owner.goto(`${DESK}?tab=kiem`);
  await expect(owner.getByText("Thêm thời lượng cho bài đầu.").first()).toBeVisible();
  await owner.getByRole("button", { name: "Đánh dấu đã xử lý" }).first().click();
  await expect.poll(() => sql(`select count(*) from review_comments where version_id='${VERSION}' and resolved_at is null`)).toBe("0");
  await submit(owner, "Đã thêm thời lượng.");

  await reviewer.goto("/duyet");
  await reviewer.getByRole("link", { name: /An toàn khi làm việc trên cao/ }).first().click();
  await section(reviewer, "Xuất bản").click();
  await dialog(reviewer).getByRole("button", { name: "Xuất bản bản 1" }).click();
  await expect(reviewer.getByText(/^Đã xuất bản An toàn khi làm việc trên cao/)).toBeVisible();
  expect(version("status||'|'||(published_by='46000000-0000-4000-8000-000000000001')")).toBe("published|true");
  await reviewer.goto("/duyet");
  await expect(reviewer.getByText("Không có bản nào chờ bạn duyệt")).toBeVisible();

  // Mở bản nháp kế tiếp, so với bản cũ chỉ thấy đúng chỗ đã đổi; bản đã xuất bản còn nguyên.
  await owner.goto(`/khoa/${COURSE}`);
  await owner.getByRole("button", { name: "Mở bản nháp mới" }).click();
  await owner.waitForURL(/\/ban\/(?!46200000)/);
  const next = new URL(owner.url()).pathname;
  await owner.getByRole("textbox", { name: "Tên bài" }).fill("Móc dây an toàn đúng cách");
  await expect.poll(() => sql(`select title from lessons where version_id='${next.split("/").pop()}'`), { timeout: 15_000 }).toBe("Móc dây an toàn đúng cách");
  await owner.goto(`${next}?tab=so-sanh`);
  await expect(owner.getByText("Khác gì so với bản 1")).toBeVisible();
  await expect(owner.getByText("Tên cũ: Móc dây an toàn")).toBeVisible();
  expect(sql(`select title from lessons where version_id='${VERSION}'`)).toBe("Móc dây an toàn");
});
