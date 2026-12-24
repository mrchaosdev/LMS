// Hành vi chung của trang lớp học, cả ba hướng dùng như nhau. Chuyển động nằm ở motion.js từng hướng.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const data = JSON.parse($("#evidence").textContent);
  const panel = $("#detail");
  const home = document.createComment("detail");
  panel.before(home);
  const narrow = matchMedia("(max-width: 1023px)");
  const emit = (name, detail) => document.dispatchEvent(new CustomEvent("lms:" + name, { detail }));
  let current = $('.cell[aria-pressed="true"]');

  function fill(cell) {
    const p = data.people[cell.dataset.i];
    const e = p.e[cell.dataset.c];
    panel.dataset.s = e.s;
    $(".d-who").textContent = p.n;
    $(".d-c").textContent = data.crit[cell.dataset.c];
    $(".d-s").textContent = data.stateName[e.s];
    $(".d-w").textContent = e.w;
    $(".d-by").textContent = e.by;
    $(".d-at").textContent = e.at;
    $(".d-why dd").textContent = e.why || "";
    $(".d-why").hidden = !e.why;
    $(".d-act").textContent = e.act || "";
    $(".d-act").hidden = !e.act;
  }
  function place() {
    $(".drow")?.remove();
    if (!narrow.matches) { home.after(panel); panel.hidden = false; return; }
    if (!current) { panel.hidden = true; home.after(panel); return; }
    const tr = document.createElement("tr");
    tr.className = "drow";
    const td = document.createElement("td");
    td.colSpan = 6;
    td.append(panel);
    tr.append(td);
    current.closest("tr").after(tr);
    panel.hidden = false;
  }
  function select(cell) {
    current?.setAttribute("aria-pressed", "false");
    current = cell;
    cell.setAttribute("aria-pressed", "true");
    fill(cell);
    place();
    emit("select", { cell, i: +cell.dataset.i, c: +cell.dataset.c, state: panel.dataset.s });
  }
  document.addEventListener("click", (ev) => {
    const cell = ev.target.closest(".cell");
    if (cell) select(cell);
  });
  $(".d-x").addEventListener("click", () => {
    const back = current;
    current?.setAttribute("aria-pressed", "false");
    current = null;
    place();
    back?.focus();
  });
  $(".d-act").addEventListener("click", (ev) => say("Đã ghi yêu cầu: " + ev.target.textContent.toLowerCase() + ". Dữ liệu mẫu, chưa gửi đi."));

  $$(".filters button").forEach((b) => b.addEventListener("click", () => {
    $$(".filters button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    const f = b.dataset.f;
    $$("tr[data-g]").forEach((r) => { r.hidden = f !== "all" && r.dataset.g !== f; });
    $$(".ev tbody").forEach((body) => {
      const n = $$("tr[data-g]:not([hidden])", body).length;
      body.hidden = n === 0;
      $("[data-n]", body).textContent = n;
    });
    if (current?.closest("tr").hidden) {
      const first = $("tr[data-g]:not([hidden]) .cell.missing, tr[data-g]:not([hidden]) .cell.failed") || $("tr[data-g]:not([hidden]) .cell");
      select(first);
    }
    emit("filter", { f });
  }));

  const dlg = $("#dlg"), pub = $("#pub");
  pub.addEventListener("click", () => { dlg.showModal(); emit("dialog", {}); });
  $("#dno").addEventListener("click", () => dlg.close());
  $("#dyes").addEventListener("click", () => {
    dlg.close();
    pub.disabled = true;
    pub.textContent = "Đã công bố 18 kết quả";
    const now = $(".steps .now span");
    if (now) now.textContent = "Xong 15.01";
    $(".steps .now")?.classList.replace("now", "done");
    document.body.classList.add("published");
    say("Đã công bố 18 kết quả. 6 học viên được giữ lại.");
    emit("publish", {});
  });
  let timer;
  function say(text) {
    const el = $("#toast");
    el.textContent = text;
    el.classList.add("on");
    clearTimeout(timer);
    timer = setTimeout(() => el.classList.remove("on"), 5000);
  }

  fill(current);
  if (narrow.matches) { current.setAttribute("aria-pressed", "false"); current = null; }
  place();
  narrow.addEventListener("change", place);
  window.LMS = { data };
})();
