// Hướng A: một chuyến đánh giá. Cuộn trang là bước đi, tới trạm nào thì máy ở trạm đó chạy.
// Không có GSAP hoặc người xem tắt chuyển động: trang vẫn đủ nội dung, xếp thành lưới.
(() => {
  if (!window.gsap) return;
  const mm = gsap.matchMedia();
  const ok = "(prefers-reduced-motion: no-preference)";

  if (document.body.classList.contains("class")) {
    mm.add(ok, () => {
      const pop = () => gsap.fromTo(".d-in", { y: 14 }, { y: 0, duration: 0.18, ease: "power2.out", overwrite: true });
      const dim = (e) => document.querySelectorAll(".hm").forEach((h) => h.classList.toggle("dim", e.detail.f !== "all" && h.dataset.g !== e.detail.f));
      const jump = () => gsap.timeline()
        .to('.hm[data-g="ready"] .hi', { y: -16, duration: 0.14, stagger: 0.02, ease: "power2.out" })
        .to('.hm[data-g="ready"] .hi', { y: 0, duration: 0.18, stagger: 0.02, ease: "bounce.out" }, 0.14);
      document.addEventListener("lms:select", pop);
      document.addEventListener("lms:filter", dim);
      document.addEventListener("lms:publish", jump);
      return () => {
        document.removeEventListener("lms:select", pop);
        document.removeEventListener("lms:filter", dim);
        document.removeEventListener("lms:publish", jump);
      };
    });
    return;
  }
  if (!window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);

  // Máy ở mỗi trạm. Dùng chung cho cuộn tới và trỏ chuột.
  const machine = (st) => {
    const q = gsap.utils.selector(st);
    const tl = gsap.timeline({ paused: true });
    const has = (s) => q(s).length > 0;
    if (has(".belt")) tl.from(q(".belt"), { x: -170, duration: 0.9, ease: "power1.inOut" }, 0).fromTo(q(".arm"), { y: -34 }, { y: 0, duration: 0.3 }, 0.8);
    if (has(".rot")) tl.fromTo(q(".rot"), { scaleX: 1, transformOrigin: "50% 50%" }, { scaleX: -1, duration: 0.45, repeat: 1, yoyo: true, ease: "sine.inOut" }, 0).from(q(".drop"), { y: -26, scale: 0.2, transformOrigin: "50% 0%", duration: 0.5, ease: "power2.in" }, 0.3);
    if (has(".rope")) tl.fromTo(q(".rope"), { rotation: -16, transformOrigin: "0% 100%" }, { rotation: 0, duration: 0.9, ease: "elastic.out(1,0.4)" }, 0);
    if (has(".needle")) tl.fromTo(q(".needle"), { rotation: -130, svgOrigin: "465 334" }, { rotation: 0, svgOrigin: "465 334", duration: 1, ease: "elastic.out(1,0.55)" }, 0);
    if (has(".lock")) tl.fromTo(q(".lock"), { rotation: -28, transformOrigin: "50% 50%" }, { rotation: 0, duration: 0.7, ease: "elastic.out(1,0.35)" }, 0);
    if (has(".flake")) tl.fromTo(q(".flake"), { rotation: -120, transformOrigin: "50% 50%" }, { rotation: 0, duration: 0.9, ease: "power2.out" }, 0);
    if (has(".robot")) tl.fromTo(q(".robot"), { rotation: 9, svgOrigin: "850 60" }, { rotation: 0, svgOrigin: "850 60", duration: 0.7, ease: "power2.inOut" }, 0);
    if (has(".led")) tl.fromTo(q(".led"), { opacity: 0.2 }, { opacity: 1, duration: 0.15, stagger: { each: 0.03, from: "random" } }, 0);
    tl.fromTo(q(".tag"), { scale: 0, transformOrigin: "40% 40%" }, { scale: 1, duration: 0.45, ease: "back.out(2)" }, 0.45);
    return tl;
  };

  mm.add(ok, () => {
    gsap.from(".hero .rise", { yPercent: 105, duration: 0.9, stagger: 0.12, ease: "power3.out" });
    gsap.from(".hero .sun", { y: 220, duration: 1.4, ease: "power2.out" });
    document.querySelectorAll(".st").forEach((st) => {
      st.tl = machine(st);
      st.tl.progress(1);
      st.addEventListener("mouseenter", () => { if (!st.tl.isActive()) st.tl.restart(); });
    });
    gsap.from(".biz .hi", {
      y: -60, opacity: 0, duration: 0.4, ease: "bounce.out", stagger: 0.035,
      scrollTrigger: { trigger: ".biz .rack", start: "top 80%" },
    });
    gsap.fromTo(".cert", { rotation: -7 }, { rotation: 3, ease: "none", scrollTrigger: { trigger: ".ver", start: "top bottom", end: "center center", scrub: true } });
  });

  mm.add(ok + " and (min-width: 1024px) and (min-height: 640px)", () => {
    const walk = document.querySelector(".walk");
    const track = walk.querySelector(".track");
    const rail = walk.querySelector(".rail");
    const after = rail.nextSibling;
    const links = [...rail.querySelectorAll("a")];
    const stations = [...walk.querySelectorAll(".st")];
    walk.classList.add("walking");
    walk.append(rail);
    const dist = () => track.scrollWidth - innerWidth;
    const legs = { back: walk.querySelector(".walker .back"), front: walk.querySelector(".walker .front"), board: walk.querySelector(".walker .board") };
    const step = (x) => {
      const a = Math.sin(x / 34) * 24;
      gsap.set(legs.back, { rotation: a, svgOrigin: "-6 -92" });
      gsap.set(legs.front, { rotation: -a, svgOrigin: "5 -92" });
      gsap.set(".walker", { y: -Math.abs(Math.cos(x / 34)) * 5 });
    };
    // Một ngày đánh giá: sáng, trưa, chiều.
    const sky = gsap.utils.interpolate(["#cfe1df", "#f3e6bd", "#f6c79c"]);
    const pan = gsap.to(track, {
      x: () => -dist(), ease: "none",
      scrollTrigger: {
        trigger: walk, pin: true, start: "top top", end: () => "+=" + dist() * 0.85, scrub: 0.4, invalidateOnRefresh: true,
        onRefresh: (self) => step(self.progress * dist()),
      },
      onUpdate() {
        const x = this.progress() * dist();
        const still = this.progress() === 0 || this.progress() === 1;
        step(still ? 0 : x);
        walk.style.backgroundColor = sky(this.progress());
        const eye = innerWidth * 0.62;
        let k = -1;
        stations.forEach((s, i) => { if (s.offsetLeft - x < eye) k = i; });
        links.forEach((l, i) => (i === k ? l.setAttribute("aria-current", "true") : l.removeAttribute("aria-current")));
      },
    });
    stations.forEach((st) => ScrollTrigger.create({
      trigger: st, containerAnimation: pan, start: "left 60%", onEnter: () => st.tl.restart(), onEnterBack: () => st.tl.restart(),
    }));
    const go = (ev) => {
      const a = ev.target.closest('a[href^="#"]');
      if (!a) return;
      const id = a.getAttribute("href").slice(1);
      const i = id === "linh-vuc" ? 0 : stations.findIndex((s) => s.id === id);
      if (i < 0) return;
      ev.preventDefault();
      const x = Math.min(dist(), stations[i].offsetLeft - innerWidth * 0.19);
      const tr = pan.scrollTrigger;
      scrollTo({ top: tr.start + (x / dist()) * (tr.end - tr.start), behavior: "smooth" });
    };
    // Dùng bàn phím: tiêu điểm vào trạm nào thì đi tới trạm đó.
    const focus = (ev) => {
      const st = ev.target.closest(".st");
      if (!st || !ev.target.matches(":focus-visible")) return;
      track.parentElement.scrollLeft = 0;
      const tr = pan.scrollTrigger;
      scrollTo({ top: tr.start + (Math.min(dist(), st.offsetLeft - innerWidth * 0.19) / dist()) * (tr.end - tr.start), behavior: "auto" });
    };
    document.addEventListener("click", go);
    walk.addEventListener("focusin", focus);
    document.fonts.ready.then(() => ScrollTrigger.refresh());
    return () => {
      document.removeEventListener("click", go);
      walk.removeEventListener("focusin", focus);
      walk.classList.remove("walking");
      walk.style.backgroundColor = "";
      track.insertBefore(rail, after);
      links.forEach((l) => l.removeAttribute("aria-current"));
    };
  });
})();
