// Hướng C: đo để biết. Họa tiết bắt đầu lệch, rồi về đúng chuẩn khi người đọc tới nơi.
(() => {
  const isClass = document.body.classList.contains("class");
  const ring = document.querySelector(".ring");
  if (isClass) {
    // Vòng bằng chứng và bảng nói cùng một điều: chọn ở đâu cũng được.
    const mark = (i, c) => {
      ring.querySelectorAll(".sel").forEach((s) => s.classList.remove("sel"));
      ring.querySelector(`.sg[data-i="${i}"][data-c="${c}"]`)?.classList.add("sel");
    };
    const first = document.querySelector('.cell[aria-pressed="true"]');
    if (first) mark(first.dataset.i, first.dataset.c);
    document.addEventListener("lms:select", (e) => mark(e.detail.i, e.detail.c));
    ring.addEventListener("click", (e) => {
      const s = e.target.closest(".sg");
      if (!s) return;
      const cell = document.querySelector(`.cell[data-i="${s.dataset.i}"][data-c="${s.dataset.c}"]`);
      if (cell.closest("tr").hidden) document.querySelector('.filters [data-f="all"]').click();
      cell.click();
      cell.scrollIntoView({ block: "nearest" });
    });
    const table = document.querySelector(".ev");
    const pick = (test) => {
      ring.classList.toggle("pick", !!test);
      ring.querySelectorAll(".sp").forEach((s) => s.classList.toggle("on", !!test && test(s)));
    };
    let filter = null;
    table.addEventListener("mouseover", (e) => { const r = e.target.closest("tr[data-g]"); if (r) pick((s) => s.dataset.i === r.dataset.i); });
    table.addEventListener("mouseleave", () => pick(filter));
    document.addEventListener("lms:filter", (e) => { filter = e.detail.f === "all" ? null : (s) => s.dataset.g === e.detail.f; pick(filter); });
  }
  if (!window.gsap) return;
  const mm = gsap.matchMedia();
  const ok = "(prefers-reduced-motion: no-preference)";

  if (isClass) {
    mm.add(ok, () => {
      const nudge = (e) => gsap.fromTo(`.sg[data-i="${e.detail.i}"][data-c="${e.detail.c}"]`, { scale: 1.12, svgOrigin: "250 250" }, { scale: 1, duration: 0.18, ease: "power2.out", clearProps: "transform" });
      const sweep = () => gsap.fromTo('.sp[data-g="ready"]', { scale: 0.9, svgOrigin: "250 250" }, { scale: 1, duration: 0.18, stagger: 0.02, ease: "back.out(3)", clearProps: "transform" });
      document.addEventListener("lms:select", nudge);
      document.addEventListener("lms:publish", sweep);
      return () => { document.removeEventListener("lms:select", nudge); document.removeEventListener("lms:publish", sweep); };
    });
    return;
  }
  if (!window.ScrollTrigger || !window.PATTERNS) return;
  gsap.registerPlugin(ScrollTrigger);

  const bind = (svg) => {
    const make = PATTERNS[svg.dataset.p];
    const paths = [...svg.children];
    const state = { k: 0 };
    state.draw = () => make(state.k).forEach((p, i) => paths[i].setAttribute("d", p.d));
    return state;
  };

  mm.add(ok, () => {
    const states = [];
    const hero = document.querySelector(".hero");
    const big = bind(hero.querySelector(".pat"));
    states.push(big);
    big.k = 1;
    big.draw();
    gsap.to(big, { k: 0, duration: 2.4, ease: "elastic.out(1,0.45)", onUpdate: big.draw });
    gsap.from(hero.querySelectorAll(".pat path"), { opacity: 0, duration: 0.3, stagger: 0.05 });

    // Cuộn tới bìa nào thì họa tiết của bìa đó được chỉnh về chuẩn. Trỏ vào thì lệch nhẹ rồi tự về.
    gsap.utils.toArray(".cover").forEach((cover) => {
      const s = bind(cover.querySelector(".pat"));
      states.push(s);
      gsap.fromTo(s, { k: 1 }, { k: 0, ease: "none", onUpdate: s.draw, scrollTrigger: { trigger: cover, start: "top bottom", end: "center 60%", scrub: 0.5 } });
      cover.addEventListener("mouseenter", () => {
        if (s.k > 0.05) return;
        gsap.fromTo(s, { k: 0 }, { k: 0.35, duration: 0.2, ease: "power2.out", onUpdate: s.draw, onComplete: () => gsap.to(s, { k: 0, duration: 1.1, ease: "elastic.out(1,0.4)", onUpdate: s.draw }) });
      });
    });

    const seal = bind(document.querySelector(".seal .pat"));
    states.push(seal);
    gsap.fromTo(seal, { k: 1 }, { k: 0, ease: "none", onUpdate: seal.draw, scrollTrigger: { trigger: ".ver", start: "top bottom", end: "center center", scrub: 0.5 } });
    const stamp = () => gsap.fromTo(seal, { k: 0.8 }, { k: 0, duration: 0.7, ease: "power3.out", onUpdate: seal.draw });
    document.addEventListener("lms:verify", stamp);

    gsap.from(".biz .sp", { rotation: -40, opacity: 0, svgOrigin: "250 250", duration: 0.6, stagger: 0.03, ease: "power3.out", scrollTrigger: { trigger: ".biz .ring", start: "top 75%" } });
    document.fonts.ready.then(() => ScrollTrigger.refresh());
    return () => { document.removeEventListener("lms:verify", stamp); states.forEach((s) => { s.k = 0; s.draw(); }); };
  });

  // Đầu dò: con trỏ đo khoảng cách tới tâm vòng.
  mm.add(ok + " and (hover: hover) and (min-width: 1024px)", () => {
    const hero = document.querySelector(".hero"), svg = hero.querySelector(".probe");
    const x = svg.querySelector(".px"), y = svg.querySelector(".py"), r = svg.querySelector(".pr");
    const pos = { x: 300, y: 300 };
    const draw = () => {
      gsap.set(x, { attr: { x1: pos.x, x2: pos.x } });
      gsap.set(y, { attr: { y1: pos.y, y2: pos.y } });
      gsap.set(r, { attr: { x2: pos.x, y2: pos.y } });
    };
    const move = (e) => {
      const b = svg.getBoundingClientRect();
      const nx = ((e.clientX - b.left) / b.width) * 600, ny = ((e.clientY - b.top) / b.height) * 600;
      const near = Math.hypot(nx - 300, ny - 300) < 330;
      gsap.to(svg, { opacity: near ? 1 : 0, duration: 0.2, overwrite: "auto" });
      gsap.to(pos, { x: nx, y: ny, duration: 0.25, ease: "power2.out", overwrite: true, onUpdate: draw });
    };
    const out = () => gsap.to(svg, { opacity: 0, duration: 0.2, overwrite: "auto" });
    hero.addEventListener("pointermove", move);
    hero.addEventListener("pointerleave", out);
    return () => { hero.removeEventListener("pointermove", move); hero.removeEventListener("pointerleave", out); };
  });
})();
