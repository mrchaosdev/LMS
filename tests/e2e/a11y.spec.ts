import { expect, test, type Page } from "@playwright/test";
import { signedIn } from "./support/app";
import { sql } from "./support/db";

const SAMPLE = "37000000-0000-4000-8000-000000000002";
const COURSE = "/khoa-hoc/danh-gia-vien-noi-bo-iso-9001";
const STUDIO = "/khoa/46100000-0000-4000-8000-000000000001";
const DESK = `${STUDIO}/ban/46200000-0000-4000-8000-000000000001`;
const STUDY = "/hoc/47000000-0000-4000-8000-000000000001";
const WORK = "47400000-0000-4000-8000-000000000001";
const SCREENS: [string, string[]][] = [
  ["e2e-owner", ["/duyet", STUDIO, `${STUDIO}/cau-hoi`, DESK, `${DESK}?tab=bai-thi`, `${DESK}?tab=dieu-kien`, `${DESK}?tab=so-sanh`, `${DESK}?tab=kiem`]],
  ["", ["/", "/khoa-hoc", COURSE, `${COURSE}/dang-ky`, "/lich-khai-giang", "/doanh-nghiep?khoa=haccp-can-ban", "/tra-chung-chi", "/dang-nhap"]],
  ["e2e-hoc-vien-1", ["/hoc", STUDY, `${STUDY}/bai/47200000-0000-4000-8000-000000000001`, "/lo-trinh", "/ghi-chu", "/ho-so", "/chung-chi", "/tai-khoan", `${STUDY}/bai-nop/47300000-0000-4000-8000-000000000001`, "/nhan-xet", "/yeu-cau"]],
  ["e2e-giang-vien", ["/lop", `/lop/${SAMPLE}`, `/lop/${SAMPLE}?tab=diem-danh`, `/lop/${SAMPLE}?tab=thong-tin`, `/lop/${WORK}?tab=bai-nop`, `/lop/${WORK}/bai-nop/47500000-0000-4000-8000-000000000004`]],
  ["e2e-quan-tri", ["/quan-tri/tong-quan", "/quan-tri", "/quan-tri/chung-chi", "/quan-tri/nhat-ky", "/dang-ky-hoc", "/danh-muc", "/danh-muc/31000000-0000-4000-8000-000000000001", `/lop/${SAMPLE}?tab=ghi-danh`, `/lop/${WORK}?tab=cho`, "/lop/47400000-0000-4000-8000-000000000002?tab=khao-sat", "/xu-ly-yeu-cau", "/quan-ly-lo-trinh", "/quan-ly-lo-trinh/moi", "/quan-ly-lo-trinh/47700000-0000-4000-8000-000000000001"]],
];

// Lời chào lần đầu che trang; kịch bản lớp học đã thử riêng hộp thoại đó.
test.beforeAll(() => {
  sql(`insert into user_preferences(user_id,welcomed_at) select id,now() from users where email='hoc-vien-1@example.test' on conflict (user_id) do update set welcomed_at=now()`);
});

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await expect(page.getByText("Đang tải", { exact: true })).toHaveCount(0);
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test("rộng 360px: không tràn ngang", async ({ browser }) => {
  test.setTimeout(240_000);
  for (const [token, paths] of SCREENS) {
    const page = await signedIn(browser, token, { viewport: { width: 360, height: 740 } });
    for (const path of paths) {
      await open(page, path);
      expect.soft(await overflow(page), path).toBeLessThanOrEqual(0);
    }
  }
});

test("chữ 200%: không tràn ngang", async ({ browser }) => {
  test.setTimeout(240_000);
  for (const [token, paths] of SCREENS) {
    const page = await signedIn(browser, token, { viewport: { width: 1280, height: 800 } });
    // Như khi người dùng tăng cỡ chữ mặc định của trình duyệt lên gấp đôi.
    await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => document.head.insertAdjacentHTML("beforeend", "<style>:root{font-size:200%}</style>")));
    for (const path of paths) {
      await open(page, path);
      expect.soft(await overflow(page), path).toBeLessThanOrEqual(0);
    }
  }
});

test("mọi ô nhập, nút và liên kết đều có tên; mỗi trang một tiêu đề lớn", async ({ browser }) => {
  test.setTimeout(240_000);
  for (const [token, paths] of SCREENS) {
    const page = await signedIn(browser, token);
    for (const path of paths) {
      await open(page, path);
      const bad = await page.evaluate(() => {
        const name = (e: Element) =>
          e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") || (e as HTMLInputElement).labels?.[0]?.textContent?.trim() || (/^(INPUT|SELECT|TEXTAREA)$/.test(e.tagName) ? "" : e.textContent?.trim());
        const list = [...document.querySelectorAll("a,button,input,select,textarea")].filter((e) => !e.closest("[aria-hidden=true]") && e.getClientRects().length && !name(e));
        return [...list.map((e) => e.outerHTML.slice(0, 120)), ...(document.querySelectorAll("h1").length === 1 ? [] : ["số h1 khác 1"]), ...(document.documentElement.lang === "vi" ? [] : ["lang"])];
      });
      expect.soft(bad, path).toEqual([]);
    }
  }
});

test("đăng ký khóa học chỉ bằng bàn phím", async ({ page }) => {
  const tabTo = async (matches: () => boolean) => {
    for (let i = 0; i < 80; i++) {
      await page.keyboard.press("Tab");
      if (await page.evaluate(matches)) return;
    }
    throw new Error("Tab 80 lần không tới");
  };
  await open(page, COURSE);
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Bỏ qua phần đầu trang" })).toBeFocused();
  await tabTo(() => document.activeElement?.textContent === "Đăng ký giữ chỗ");
  const outline = await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle);
  expect(outline).not.toBe("none");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/dang-ky/);
  await expect(page.getByLabel("Họ và tên")).toBeVisible();
  await tabTo(() => (document.activeElement as HTMLInputElement).autocomplete === "name");
  await page.keyboard.type("Người Dùng Bàn Phím");
  await page.keyboard.press("Tab");
  await page.keyboard.type("ban-phim@example.test");
  await page.keyboard.press("Tab");
  await page.keyboard.type("0900000444");
  await tabTo(() => (document.activeElement as HTMLInputElement).type === "checkbox");
  await page.keyboard.press("Space");
  await tabTo(() => document.activeElement?.textContent === "Gửi đăng ký");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Đã nhận đăng ký" })).toBeFocused();
});

test("bảng bằng chứng đi bằng phím mũi tên, Esc trả tiêu điểm", async ({ browser }) => {
  const page = await signedIn(browser, "e2e-giang-vien");
  await open(page, `/lop/${SAMPLE}`);
  const cell = page.getByRole("button", { name: /, Bài học: / }).first();
  await cell.focus();
  await page.keyboard.press("ArrowRight");
  const next = page.getByRole("button", { name: /, Chuyên cần: / }).first();
  await expect(next).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Chọn một ô trong bảng để xem ai ghi và lúc nào.")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(next).toBeFocused();
});
