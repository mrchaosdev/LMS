// Trang bài xuất từ LMS: chấm câu trong bài và báo tiến độ qua SCORM 1.2. Không có LMS thì bài vẫn đọc được.
(function () {
  "use strict";
  function find(from) {
    var w = from;
    for (var i = 0; w && i < 20; i++) {
      try { if (w.API) return w.API; } catch (e) { return null; }
      if (w.parent === w) break;
      w = w.parent;
    }
    return null;
  }
  var api = find(window) || (window.opener ? find(window.opener) : null);
  var started = Date.now();
  var open = false;
  function call(name, a, b) {
    try { return b === undefined ? api[name](a) : api[name](a, b); } catch (e) { return ""; }
  }
  if (api) open = String(call("LMSInitialize", "")) === "true";
  var get = function (key) { return open ? String(call("LMSGetValue", key) || "") : ""; };
  var set = function (key, value) { if (open) call("LMSSetValue", key, value); };

  var forms = [].slice.call(document.querySelectorAll("form"));
  var done = document.getElementById("done");
  var note = document.getElementById("note");
  // {thứ tự câu: [các lựa chọn đã bấm]}, ngắn để vừa 4.096 ký tự của suspend_data.
  var saved = {};
  try { saved = JSON.parse(get("cmi.suspend_data")) || {}; } catch (e) { saved = {}; }
  var status = get("cmi.core.lesson_status");
  var finished = status === "completed" || status === "passed";

  function inputs(form) { return [].slice.call(form.querySelectorAll("input")); }
  function right(form) {
    return inputs(form).every(function (x) { return x.checked === x.hasAttribute("data-right"); });
  }
  function show(form) {
    var ok = right(form);
    var verdict = form.querySelector(".verdict");
    verdict.className = "verdict " + (ok ? "right" : "wrong");
    verdict.textContent = verdict.getAttribute(ok ? "data-right" : "data-wrong");
    form.querySelectorAll("[data-feedback]").forEach(function (p) {
      p.hidden = !inputs(form)[Number(p.getAttribute("data-feedback"))].checked;
    });
    var why = form.querySelector(".why");
    if (why) why.hidden = !(ok || form.hasAttribute("data-tried"));
    form.setAttribute("data-tried", "");
    form.setAttribute("data-ok", ok ? "1" : "0");
  }
  function left() {
    return forms.filter(function (f) {
      return !f.hasAttribute("data-ok") || (f.hasAttribute("data-must") && f.getAttribute("data-ok") !== "1");
    });
  }
  function refresh() {
    var n = left().length;
    done.disabled = finished || n > 0;
    note.textContent = finished ? note.getAttribute("data-done") : n ? note.getAttribute("data-left").replace("{n}", n) : "";
  }
  function store() {
    set("cmi.suspend_data", JSON.stringify(saved));
    if (!finished) set("cmi.core.lesson_status", "incomplete");
    if (open) call("LMSCommit", "");
  }

  forms.forEach(function (form, index) {
    var before = saved[index];
    if (Array.isArray(before)) {
      inputs(form).forEach(function (x, i) { x.checked = before.indexOf(i) >= 0; });
      show(form);
    }
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var picked = [];
      inputs(form).forEach(function (x, i) { if (x.checked) picked.push(i); });
      if (!picked.length) return;
      saved[index] = picked;
      show(form);
      refresh();
      store();
    });
  });

  done.addEventListener("click", function () {
    finished = true;
    refresh();
    set("cmi.core.lesson_status", "completed");
    if (open) call("LMSCommit", "");
  });

  var place = get("cmi.core.lesson_location");
  if (/^b\d+$/.test(place) && document.getElementById(place)) document.getElementById(place).scrollIntoView();
  var timer;
  window.addEventListener("scroll", function () {
    clearTimeout(timer);
    timer = setTimeout(function () {
      var at = [].slice.call(document.querySelectorAll("main > section")).filter(function (s) {
        return s.getBoundingClientRect().top < window.innerHeight / 3;
      }).pop();
      if (at) set("cmi.core.lesson_location", at.id);
    }, 800);
  }, { passive: true });

  window.addEventListener("pagehide", function () {
    if (!open) return;
    var s = Math.floor((Date.now() - started) / 1000);
    var two = function (n) { return (n < 10 ? "0" : "") + n; };
    set("cmi.core.session_time", two(Math.min(9999, Math.floor(s / 3600))) + ":" + two(Math.floor(s / 60) % 60) + ":" + two(s % 60));
    set("cmi.core.exit", finished ? "" : "suspend");
    call("LMSFinish", "");
    open = false;
  });
  if (!status || status === "not attempted") store();
  refresh();
})();
