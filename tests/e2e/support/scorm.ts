import type { BrowserContext, Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { sql } from "./db";

/** Trang LMS tối giản, chỉ nối trình chạy SCORM thật với API thật. */
export const HOST = "http://127.0.0.1:5174";
export const signIn = (context: BrowserContext, token: string) =>
  context.addCookies([{ name: "__Host-lms", value: token, domain: "127.0.0.1", path: "/", secure: true, httpOnly: true, sameSite: "Lax" }]);
export const importPackage = (page: Page, data: Buffer) =>
  page.request.post(`${HOST}/api/scorm/packages`, { headers: { Origin: HOST, "Content-Type": "application/zip", Cookie: "__Host-lms=e2e-owner" }, data });
export const lesson = (page: Page) => page.frameLocator("#lesson").frameLocator("iframe");

/** Mỗi test một lớp và một ghi danh mới, dùng chung gói đã nhập. */
export function newLesson(packageId: string) {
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
