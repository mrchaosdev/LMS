import { expect, test, type Page } from "@playwright/test";
import { APP, cookie, signedIn } from "./support/app";
import { sql } from "./support/db";
import { xlsx } from "./support/xlsx.mjs";

const ORDER = "43000000-0000-4000-8000-000000000001";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** 200 người ở dòng 2 đến 202 của Excel; dòng 120 để trống để số dòng không trùng số thứ tự. */
function people(): string[][] {
  const rows: string[][] = [["STT", "Họ tên", "Email"]];
  for (let line = 2; line <= 202; line++) rows.push(line === 120 ? [] : [String(line - 1), `Nguyễn Thị Mẫu ${line}`, `cn-${line}@thep.example.test`]);
  const set = (line: number, name: string, email: string) => (rows[line - 1] = [String(line - 1), name, email]);
  set(17, "Thiếu Email", "");
  set(58, "Sai Email", "cn-58.thep.example.test");
  set(99, "", "cn-99@thep.example.test");
  set(143, "Trùng Người", "CN-20@thep.example.test");
  set(188, "Dài".repeat(80), "cn-188@thep.example.test");
  return rows;
}
const file = (rows: string[][]) => ({ name: "danh-sach.xlsx", mimeType: XLSX, buffer: xlsx(rows) });
const line = (page: Page, n: number) => page.getByRole("listitem").filter({ has: page.getByText(`Dòng ${n}`, { exact: true }) });
const count = (where: string) => Number(sql(`select count(*) from seats where order_id='${ORDER}' and ${where}`));

test("doanh nghiệp nhập Excel 200 dòng: lỗi đúng dòng, sửa rồi mời", async ({ browser }) => {
  const page = await signedIn(browser, "e2e-doanh-nghiep-a");
  await page.goto(`/don/${ORDER}/giao-cho?cach=excel`);
  await page.getByLabel("Chọn file Excel").setInputFiles(file(people()));
  await expect(page.getByRole("heading", { name: "Xem lại 200 dòng" })).toBeVisible();
  await expect(page.getByText("195 người hợp lệ, đơn còn 200 chỗ trống")).toBeVisible();
  expect(count("state<>'unassigned'"), "xem trước không được ghi gì").toBe(0);

  await page.getByLabel("Chỉ hiện dòng lỗi (5)").check();
  await expect(line(page, 17)).toContainText("Thiếu email");
  await expect(line(page, 58)).toContainText("Email sai dạng");
  await expect(line(page, 99)).toContainText("Thiếu họ tên");
  await expect(line(page, 143)).toContainText("Trùng email với dòng 20");
  await expect(line(page, 188)).toContainText("Họ tên dài quá 200 ký tự");
  await expect(line(page, 20)).toHaveCount(0);

  await page.getByRole("button", { name: "Sửa dòng 58" }).click();
  await page.getByLabel("Email", { exact: true }).fill("cn-58@thep.example.test");
  await page.getByRole("button", { name: "Xong", exact: true }).click();
  await expect(page.getByText("4 dòng lỗi sẽ không được mời.")).toBeVisible();
  await page.getByRole("button", { name: "Mời 196 người" }).click();

  await page.waitForURL(`**/don/${ORDER}`);
  await expect(page.getByText("Đã mời 196 người.")).toBeVisible();
  await expect(page.getByText("Còn 4 trong 200 chỗ chưa giao").first()).toBeVisible();
  expect(count("state='invited'")).toBe(196);
  expect(count("state='unassigned'")).toBe(4);
  // Thư do việc nền gửi dần sau khi mời, đủ mỗi người đúng một thư.
  const sent = () => sql(`select count(*)||'/'||count(distinct i.seat_id) from invitations i join seats s on s.id=i.seat_id where s.order_id='${ORDER}'`);
  await expect.poll(sent, { timeout: 30_000 }).toBe("196/196");
  expect(sql(`select assignee_name from seats where order_id='${ORDER}' and assignee_email='cn-121@thep.example.test'`)).toBe("Nguyễn Thị Mẫu 121");

  // Nhập lại đúng file đó: ai đã có chỗ thì báo ở dòng của họ, không mời lần hai.
  await page.goto(`/don/${ORDER}/giao-cho?cach=excel`);
  await page.getByLabel("Chọn file Excel").setInputFiles(file(people()));
  await expect(line(page, 2)).toContainText("Người này đã có chỗ trong đơn");
  await expect(page.getByRole("button", { name: /^Mời \d+ người$/ })).toBeDisabled();
  expect(count("state='invited'")).toBe(196);
});

test("file hỏng, thiếu cột và đơn của doanh nghiệp khác đều bị từ chối", async ({ request }) => {
  const send = (token: string, data: Buffer) => request.post(`${APP}/api/orders/${ORDER}/import-preview`, { headers: { ...cookie(token), "Content-Type": XLSX }, data });
  for (const data of [Buffer.from("không phải Excel"), xlsx([["Tên", "Điện thoại"], ["Mẫu", "0"]])]) {
    const r = await send("e2e-doanh-nghiep-a", data);
    expect(r.status()).toBe(422);
    expect((await r.json()).code).toBe("file_rejected");
  }
  expect((await send("e2e-doanh-nghiep-b", xlsx(people()))).status()).toBe(404);
});
