import { expect, test } from "@playwright/test";
import { signedIn } from "./support/app";
import { sql } from "./support/db";

test("khách tìm khóa, lọc, mở khóa rồi quay lại vẫn còn bộ lọc", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("main").getByRole("searchbox", { name: "Tìm khóa học" }).fill("an toan");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/khoa-hoc\?q=/);
  await expect(page.getByRole("status").filter({ hasText: /^3 khóa học$/ })).toBeVisible();
  await page.getByRole("radio", { name: "Nhận thức" }).click();
  await expect(page).toHaveURL(/level=foundation/);
  await expect(page.getByRole("status").filter({ hasText: /^2 khóa học$/ })).toBeVisible();
  await page.getByRole("article").getByRole("link").first().click();
  await expect(page.getByRole("link", { name: "Đăng ký giữ chỗ" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/level=foundation/);
});

test("đăng ký giữ chỗ, điều phối viên liên hệ rồi ghi danh", async ({ page, browser }) => {
  await page.goto("/khoa-hoc/danh-gia-vien-noi-bo-iso-14001");
  await page.getByRole("link", { name: "Đăng ký giữ chỗ" }).click();
  await page.getByRole("button", { name: "Gửi đăng ký" }).click();
  await expect(page.getByLabel("Họ và tên")).toBeFocused();
  await expect(page.getByText("Email chưa đúng, ví dụ ten@congty.vn.")).toBeVisible();
  await page.getByLabel("Họ và tên").fill("Đặng Thị Ưu Mẫu");
  await page.getByLabel("Email").fill("uu-mau@example.test");
  await page.getByLabel("Số điện thoại").fill("0900 000 333");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Gửi đăng ký" }).click();
  await expect(page.getByRole("heading", { name: "Đã nhận đăng ký" })).toBeFocused();
  const reference = await page.getByText(/^DK-/).innerText();

  // Quản trị, vì lớp mẫu này do điều phối viên khác phụ trách cũng phải xử lý được.
  const staff = await signedIn(browser, "e2e-quan-tri");
  await staff.goto("/quan-tri/tong-quan");
  await staff.getByRole("link", { name: /đăng ký mới chưa ai liên hệ/ }).click();
  await staff.getByLabel(/Tìm theo tên, email/).fill(reference);
  await staff.getByRole("button", { name: "Đặng Thị Ưu Mẫu" }).click();
  const panel = staff.getByRole("complementary", { name: "Chi tiết đăng ký" });
  await panel.getByLabel("Ghi chú của nhân viên").fill("Đã chốt lịch");
  await panel.getByRole("button", { name: "Đã liên hệ" }).click();
  await expect(staff.getByText("Đã lưu, Đặng Thị Ưu Mẫu: đã liên hệ.")).toBeVisible();
  await staff.getByRole("group", { name: "Trạng thái" }).getByRole("button", { name: "Đã liên hệ" }).click();
  await staff.getByRole("button", { name: "Đặng Thị Ưu Mẫu" }).click();
  await expect(panel.getByLabel("Ghi danh vào lớp")).not.toHaveValue("");
  await panel.getByRole("button", { name: "Ghi danh", exact: true }).click();
  await expect(staff.getByText(/^Đã ghi danh Đặng Thị Ưu Mẫu vào lớp/)).toBeVisible();
  expect(sql(`select r.status||'|'||(e.id is not null) from registrations r left join enrollments e on e.id=r.enrollment_id where r.reference='${reference}'`)).toBe("enrolled|true");
});

test("gỡ khóa khỏi danh mục thì khách không còn thấy", async ({ page, browser }) => {
  const staff = await signedIn(browser, "e2e-quan-tri");
  await staff.goto("/danh-muc?q=5CC");
  await staff.getByRole("link", { name: "Sửa trang giới thiệu khóa Năm công cụ cốt lõi ngành ô tô" }).click();
  await staff.getByRole("button", { name: "Lưu và gỡ khỏi danh mục" }).click();
  await expect(staff.getByText("Khóa đang ẩn, khách chưa thấy")).toBeVisible();
  await page.goto("/khoa-hoc/5-cong-cu-cot-loi");
  await expect(page.getByText("Khóa này không có trong danh mục")).toBeVisible();
  await staff.getByRole("button", { name: "Đưa lên danh mục" }).click();
  await expect(staff.getByText("Khóa đang hiện trên danh mục")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Năm công cụ cốt lõi/);
});
