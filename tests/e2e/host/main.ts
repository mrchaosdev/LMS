// Trang LMS tối giản: chỉ nối trình chạy thật với API thật.
import { mountScorm } from "../../../scorm/player/src/index";

const q = new URLSearchParams(location.search);
const api = `/api/enrollments/${q.get("enrollment")}/lessons/${q.get("lesson")}/scorm`;
const status = document.querySelector("#status") as HTMLElement;
const iframe = document.querySelector("#lesson") as HTMLIFrameElement;

const response = await fetch(api);
if (!response.ok) status.textContent = `error ${response.status}`;
else {
  mountScorm({
    iframe,
    ...(await response.json()),
    async save(state, { keepalive }) {
      const r = await fetch(api, { method: "PUT", keepalive, headers: { "Content-Type": "application/json" }, body: JSON.stringify(state) });
      if (!r.ok) throw new Error(String(r.status));
      return r.json();
    },
    onStatus: (s) => { status.textContent = s; },
  });
}
