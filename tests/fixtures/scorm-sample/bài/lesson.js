// Bài SCORM 1.2 tối thiểu, tìm API ở khung cha đúng như công cụ soạn bài thường làm.
function findApi(w) {
  for (let i = 0; i < 7 && w; i++) { if (w.API) return w.API; if (w.parent === w) break; w = w.parent; }
  return null;
}
const api = findApi(window);
const $ = (id) => document.getElementById(id);
api.LMSInitialize("");
let page = Number(api.LMSGetValue("cmi.core.lesson_location")) || 1;
$("note").value = api.LMSGetValue("cmi.suspend_data") || "";
$("page").textContent = page;
if (api.LMSGetValue("cmi.core.lesson_status") !== "completed") api.LMSSetValue("cmi.core.lesson_status", "incomplete");
function keep() {
  api.LMSSetValue("cmi.core.lesson_location", String(page));
  api.LMSSetValue("cmi.suspend_data", $("note").value);
  api.LMSCommit("");
}
$("next").onclick = () => { page = Math.min(5, page + 1); $("page").textContent = page; keep(); };
$("finish").onclick = () => {
  api.LMSSetValue("cmi.core.score.raw", "80");
  api.LMSSetValue("cmi.core.lesson_status", "completed");
  keep();
  api.LMSFinish("");
};
