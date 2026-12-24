// 1.000 người: vào trong 30 giây, lưu mỗi 20 giây trong 10 phút, cùng nộp trong 10 giây, rồi đọc lại.
// Chuẩn bị: máy chủ bản release đang chạy, đã nạp tests/fixtures/base.sql và load.sql.
import http from "k6/http";
import { sleep } from "k6";
import exec from "k6/execution";
import { Counter } from "k6/metrics";

const BASE = __ENV.LMS_URL || "http://127.0.0.1:8080";
const ORIGIN = __ENV.LMS_APP_ORIGIN || "http://127.0.0.1:5173";
const EXAM = "20000000-0000-4000-8000-000000000003";
const USERS = 1000, RAMP = 30, WORK = 600;
const lost = new Counter("lost_answers");
const incomplete = new Counter("incomplete_users");
const completed = new Counter("completed_users");

export const options = {
  scenarios: { exam: { executor: "per-vu-iterations", vus: USERS, iterations: 1, maxDuration: "16m" } },
  thresholds: {
    http_req_duration: ["p(95)<500"], http_req_failed: ["rate<0.001"],
    lost_answers: ["count==0"], incomplete_users: ["count==0"], completed_users: [`count==${USERS}`],
  },
};
const pad = (n) => String(n).padStart(12, "0");
const until = (ms) => { const s = (ms - Date.now()) / 1000; if (s > 0) sleep(s); };

export function setup() {
  if (http.get(`${BASE}/api/health`).status !== 200) exec.test.abort("máy chủ chưa chạy");
  return { t0: Date.now() };
}
export default function ({ t0 }) {
  const n = exec.vu.idInTest;
  const p = (name) => ({ headers: { "Content-Type": "application/json", Origin: ORIGIN, Cookie: `__Host-lms=load-${n}` }, tags: { name }, timeout: "30s" });
  const slot = (n / USERS) * 1000;
  until(t0 + slot * RAMP);
  const start = http.post(`${BASE}/api/exams/${EXAM}/attempts`, JSON.stringify({ enrollmentId: `23000000-0000-4000-8000-${pad(n)}` }), p("start"));
  if (start.status !== 201 && start.status !== 200) { incomplete.add(1); return; }
  const a = start.json();
  const saved = {};
  const revision = {};
  for (const q of a.questions) revision[q.id] = q.saved ? q.saved.revision : 0;
  for (let i = 0; i < WORK / 20; i++) {
    const q = a.questions[i % a.questions.length].id;
    const value = ["abcd"[(n + i) % 4]];
    revision[q] += 1;
    const r = http.put(`${BASE}/api/attempts/${a.id}/answers/${q}`, JSON.stringify({ revision: revision[q], value }), p("save"));
    // Chỉ những đáp án máy chủ đã báo lưu mới bị đối chiếu.
    if (r.status === 200 && r.json("accepted") === true) saved[q] = value[0];
    until(t0 + slot * RAMP + (i + 1) * 20000);
  }
  // Mọi người nộp trong đúng 10 giây.
  until(t0 + (RAMP + WORK) * 1000 + slot * 10);
  const done = http.post(`${BASE}/api/attempts/${a.id}/submit`, null, p("submit"));
  if (done.status !== 200) { incomplete.add(1); return; }
  until(t0 + (RAMP + WORK + 15) * 1000 + slot * 20);
  const back = http.get(`${BASE}/api/attempts/${a.id}`, p("read"));
  if (back.status !== 200) { incomplete.add(1); return; }
  const got = {};
  for (const q of back.json("questions")) if (q.saved) got[q.id] = q.saved.value[0];
  for (const q in saved) if (got[q] !== saved[q]) lost.add(1);
  const right = Object.keys(saved).filter((q) => saved[q] === "a").length * 5;
  if (done.json("score") !== right) lost.add(1);
  completed.add(1);
}
