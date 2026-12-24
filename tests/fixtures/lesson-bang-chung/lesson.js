// Chạy bài và lưu qua SCORM 1.2. Mở thẳng ngoài LMS vẫn xem được, chỉ không lưu.
function findApi(w) {
  for (let i = 0; i < 7 && w; i++) { if (w.API) return w.API; if (w.parent === w) break; w = w.parent; }
  return null;
}
const api = findApi(window);
const get = (key) => (api ? api.LMSGetValue(key) : "");
const set = (key, value) => api && api.LMSSetValue(key, value);
const $ = (id) => document.getElementById(id);
const stage = $("stage");

/** Dựng phần tử: `on*` là sự kiện, `text` là chữ, còn lại là thuộc tính. */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (value === true) node.setAttribute(key, "");
    else if (value !== false && value != null) node.setAttribute(key, value);
  }
  node.append(...children.filter(Boolean));
  return node;
}
function drawing(svg) {
  const box = el("div");
  box.innerHTML = svg; // Hình tĩnh trong scenes.js, không có dữ liệu nhập vào.
  return box;
}

const LAST = LESSON.steps.length - 1;
// gauge: lựa chọn; sort: từng ô true/false; floor: các chỗ đã xem; report: lựa chọn; checked: đã xem kết quả phiếu.
let state = { gauge: null, sort: [], floor: [], report: [], checked: false, reached: 0 };
if (api) api.LMSInitialize("");
try { state = { ...state, ...JSON.parse(get("cmi.suspend_data") || "{}") }; } catch { /* Dữ liệu cũ hỏng thì học lại từ đầu. */ }
let step = Math.min(Math.max(Number(get("cmi.core.lesson_location")) || 0, 0), LAST);
let finished = ["completed", "passed"].includes(get("cmi.core.lesson_status"));
if (!finished) set("cmi.core.lesson_status", "incomplete");

function save() {
  set("cmi.core.lesson_location", String(step));
  set("cmi.suspend_data", JSON.stringify(state));
  if (api) api.LMSCommit("");
}

const sortDone = () => LESSON.sort.items.every((_, i) => state.sort[i] != null);
const missing = [
  () => (state.gauge === null ? "Chọn một cách làm" : ""),
  () => (sortDone() ? "" : `Còn ${LESSON.sort.items.filter((_, i) => state.sort[i] == null).length} mục`),
  () => (state.floor.length < 4 ? `Đã xem ${state.floor.length} trên 4 chỗ` : ""),
  () => (state.checked ? "" : "Ghép đủ ba phần rồi kiểm phiếu"),
  () => "",
];

function points() {
  const sort = LESSON.sort.items.filter((item, i) => state.sort[i] === item.good).length;
  const report = LESSON.report.parts.filter((p, i) => p.options[state.report[i]]?.good).length;
  return { got: (LESSON.gauge.options[state.gauge]?.good ? 1 : 0) + sort + report, of: 1 + LESSON.sort.items.length + LESSON.report.parts.length };
}

const verdict = (good) => el("span", { class: "verdict", text: good ? "Đúng. " : "Chưa phải. " });
const heading = (part) => [el("h1", { text: part.title }), el("p", { class: "lead", text: part.lead })];

function gauge() {
  const answered = state.gauge !== null;
  const list = el("ul", { class: "choices" });
  LESSON.gauge.options.forEach((o, i) => {
    const mine = state.gauge === i;
    const button = el("button", {
      type: "button", class: `choice${mine ? (o.good ? " right" : " wrong") : ""}`, "aria-pressed": String(mine),
      onclick: () => { state.gauge = i; update(".choice", i); },
    }, el("span", { text: o.text }));
    if (mine) button.append(el("small", { text: o.why }));
    list.append(el("li", {}, button));
  });
  const again = answered && !LESSON.gauge.options[state.gauge].good && el("p", { class: "lead", text: "Bạn có thể chọn lại." });
  return [...heading(LESSON.gauge), el("div", { class: "split" }, drawing(GAUGE), el("div", {}, list, again))];
}

function sort() {
  const list = el("ol", { class: "sort" });
  LESSON.sort.items.forEach((item, i) => {
    const mine = state.sort[i];
    const answered = mine != null;
    const pick = (value, k) => ({ type: "button", "aria-pressed": String(mine === value), onclick: () => { state.sort[i] = value; update(".pair button", i * 2 + k); } });
    const row = el("li", { class: answered ? (mine === item.good ? "right" : "wrong") : "" },
      el("p", { id: `item${i}`, text: item.text }),
      el("div", { class: "pair", role: "group", "aria-labelledby": `item${i}` },
        el("button", { ...pick(true, 0), text: "Bằng chứng" }), el("button", { ...pick(false, 1), text: "Chưa phải" })));
    if (answered) row.append(el("p", { class: "why" }, verdict(mine === item.good), document.createTextNode(item.why)));
    list.append(row);
  });
  return [...heading(LESSON.sort), list];
}

function floor() {
  const box = el("div", { class: "floor" }, drawing(FLOOR));
  LESSON.floor.spots.forEach((s, i) => {
    const seen = state.floor.includes(i);
    const spot = el("button", { type: "button", class: "spot", "aria-pressed": String(seen), "aria-label": `Chỗ ${i + 1}: ${s.name}`, text: String(i + 1),
      onclick: () => { if (!seen) state.floor.push(i); update(".spot", i); } });
    spot.style.left = `${s.x}%`;
    spot.style.top = `${s.y}%`;
    box.append(spot);
  });
  const notes = el("dl");
  state.floor.forEach((i, order) => {
    const s = LESSON.floor.spots[i];
    const fresh = order === state.floor.length - 1 ? "fresh" : null;
    notes.append(el("dt", { class: fresh, text: s.name }), el("dd", { class: fresh, text: s.note }));
  });
  return [...heading(LESSON.floor), box,
    el("section", { class: "notes", "aria-live": "polite" }, el("h2", { text: "Ghi chép của bạn" }),
      state.floor.length ? notes : el("p", { class: "blank", text: "Chưa có gì." }))];
}

function report() {
  const { parts } = LESSON.report;
  const form = el("div", { class: "parts" });
  const sheet = el("section", { class: "sheet" }, el("h2", { text: "Phiếu không phù hợp" }));
  const marks = el("ul", { class: "marks", role: "status" });
  let input = 0;
  parts.forEach((p, i) => {
    const group = el("fieldset", {}, el("legend", { text: p.name }));
    p.options.forEach((o, k) => {
      const at = input++;
      group.append(el("label", {},
        el("input", { type: "radio", name: `part${i}`, checked: state.report[i] === k, onchange: () => { state.report[i] = k; state.checked = false; update(".parts input", at); } }),
        el("span", { text: o.text })));
    });
    form.append(group);
    const chosen = p.options[state.report[i]];
    sheet.append(el("p", {}, el("strong", { text: `${p.name}: ` }), el("span", { class: chosen ? "" : "blank", text: chosen ? chosen.text : "chưa chọn" })));
    if (state.checked && chosen) marks.append(el("li", { class: chosen.good ? "right" : "wrong" }, verdict(chosen.good), document.createTextNode(`${p.name}: ${chosen.why}`)));
  });
  const full = parts.every((_, i) => state.report[i] != null);
  sheet.append(state.checked ? marks : el("button", { type: "button", id: "check", class: "go", disabled: !full, text: "Kiểm phiếu", onclick: () => { state.checked = true; update("#stage"); } }));
  return [...heading(LESSON.report), el("div", { class: "split" }, form, sheet)];
}

function end() {
  const { got, of } = points();
  const list = el("ul", { class: "review" });
  for (const line of LESSON.end.keep) list.append(el("li", { text: line }));
  return [
    el("h1", { text: got === of ? "Bạn làm đúng hết" : `Bạn làm đúng ${got} trên ${of} việc` }),
    el("p", { class: "lead", text: got === of ? "Mang ba điều này theo khi tới lớp thực hành." : "Bạn quay lại phần nào cũng được, điểm luyện tập tính theo lần sửa cuối." }),
    list,
  ];
}

const SCREENS = [gauge, sort, floor, report, end];

function draw() {
  stage.replaceChildren(...SCREENS[step]().filter(Boolean));
  $("steps").replaceChildren(...LESSON.steps.map((name, i) => el("li", { class: i < step ? "past" : null },
    el("button", { type: "button", disabled: i > state.reached, "aria-current": i === step ? "step" : null, "aria-label": `${i + 1}. ${name}`, text: name, onclick: () => go(i) }))));
  $("back").hidden = step === 0;
  const hint = missing[step]();
  $("hint").textContent = step === LAST && finished ? "Đã ghi nhận bạn học xong bài này." : hint;
  $("next").textContent = step === LAST ? "Hoàn thành bài" : "Tiếp tục";
  $("next").disabled = Boolean(hint);
  $("next").hidden = step === LAST && finished;
}
/** Vẽ lại sau khi trả lời; trả con trỏ bàn phím về đúng chỗ vừa bấm. */
function update(selector, index = 0) {
  draw();
  document.querySelectorAll(selector)[index]?.focus({ preventScroll: true });
  save();
}
function go(target) {
  step = target;
  state.reached = Math.max(state.reached, target);
  draw();
  scrollTo(0, 0);
  stage.focus({ preventScroll: true });
  save();
}
$("back").onclick = () => go(step - 1);
$("next").onclick = () => {
  if (step < LAST) return go(step + 1);
  const { got, of } = points();
  finished = true;
  set("cmi.core.score.min", "0");
  set("cmi.core.score.max", "100");
  set("cmi.core.score.raw", String(Math.round((got * 100) / of)));
  set("cmi.core.lesson_status", "completed");
  draw();
  save();
};
addEventListener("pagehide", () => { if (api) { save(); api.LMSFinish(""); } });
draw();
