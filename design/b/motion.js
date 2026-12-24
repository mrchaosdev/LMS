// Hướng B: biển báo. Mọi thứ chuyển động như vật thật: biển treo đung đưa rồi đứng yên, bảng lật số lật tới đúng ngày.
(() => {
  const isClass = document.body.classList.contains("class");
  if (isClass) {
    // Hình trạng thái lớn trên biển chi tiết. Đây là nội dung, chạy cả khi không có GSAP.
    const holder = document.createElement("div");
    holder.className = "d-sym";
    document.querySelector(".d-in").prepend(holder);
    const syms = document.getElementById("syms").content;
    const draw = () => holder.replaceChildren(syms.querySelector(`[data-s="${document.getElementById("detail").dataset.s}"]`).firstElementChild.cloneNode(true));
    draw();
    document.addEventListener("lms:select", draw);
  }
  if (!window.gsap) return;
  const mm = gsap.matchMedia();
  const ok = "(prefers-reduced-motion: no-preference)";

  if (isClass) {
    mm.add(ok, () => {
      const turn = () => gsap.fromTo(".d-in", { rotationY: 80, transformPerspective: 900 }, { rotationY: 0, duration: 0.18, ease: "power2.out", overwrite: true });
      const wave = () => gsap.fromTo('tr[data-g="ready"] .sy', { scaleX: 0 }, { scaleX: 1, duration: 0.18, stagger: 0.004, ease: "power2.out" });
      document.addEventListener("lms:select", turn);
      document.addEventListener("lms:publish", wave);
      return () => {
        document.removeEventListener("lms:select", turn);
        document.removeEventListener("lms:publish", wave);
      };
    });
    return;
  }
  if (!window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);

  mm.add(ok, () => {
    // Mở trang: ba chữ như ba tấm biển vừa treo lên xà.
    gsap.fromTo(".hero .w", { rotationX: -95, transformPerspective: 1400, transformOrigin: "50% 0%" }, { rotationX: 0, duration: 1.7, stagger: 0.16, ease: "elastic.out(1,0.42)" });
    gsap.fromTo(".plate", { rotation: 5, transformOrigin: "8% 0%" }, { rotation: 0, duration: 1.8, delay: 0.35, ease: "elastic.out(1,0.35)" });

    // Lịch: bảng lật số như ở nhà ga, dừng đúng ngày khai giảng.
    gsap.utils.toArray(".sched li").forEach((li) => {
      const flaps = [...li.querySelectorAll(".fl")];
      const real = flaps.map((f) => f.textContent);
      const flip = () => flaps.forEach((f, i) => {
        gsap.killTweensOf(f);
        const n = 4 + i * 2;
        const tl = gsap.timeline();
        for (let k = 0; k <= n; k++) {
          tl.call(() => { f.textContent = k === n ? real[i] : String((+real[i] + 10 - ((n - k) % 10)) % 10); })
            .fromTo(f, { scaleY: 0.35, transformOrigin: "50% 50%" }, { scaleY: 1, duration: 0.075, ease: "none" });
        }
      });
      ScrollTrigger.create({ trigger: li, start: "top 88%", once: true, onEnter: flip });
      const sg = li.querySelector("svg");
      li.addEventListener("mouseenter", () => gsap.fromTo(sg, { rotation: -14, transformOrigin: "50% 0%" }, { rotation: 0, duration: 0.9, ease: "elastic.out(1,0.35)", overwrite: true }));
    });

    // Biển lĩnh vực: trỏ vào thì lật mặt sau, thấy số tiêu chuẩn. Cuộn tới thì lật một vòng.
    gsap.utils.toArray(".tile").forEach((tile) => {
      const box = tile.querySelector(".flip"), fr = tile.querySelector(".fr"), bk = tile.querySelector(".bk");
      const tl = gsap.timeline({ paused: true })
        .to(box, { scaleX: 0, duration: 0.13, ease: "power1.in" })
        .set(fr, { autoAlpha: 0 }).set(bk, { autoAlpha: 1 })
        .to(box, { scaleX: 1, duration: 0.2, ease: "power2.out" });
      tile.addEventListener("mouseenter", () => tl.play());
      tile.addEventListener("mouseleave", () => tl.reverse());
      ScrollTrigger.create({ trigger: tile, start: "top 65%", once: true, onEnter: () => tl.play().then(() => gsap.delayedCall(0.5, () => { if (!tile.matches(":hover")) tl.reverse(); })) });
    });

    // Cột chỉ đường: ba mũi biển xoay quanh cột rồi khóa đúng hướng.
    gsap.utils.toArray(".arm").forEach((a, i) => gsap.from(a, {
      scaleX: 0.08, transformOrigin: i === 1 ? "58% 50%" : "42% 50%", duration: 0.8, delay: i * 0.12, ease: "back.out(1.6)",
      scrollTrigger: { trigger: ".post", start: "top 75%" },
    }));
    document.fonts.ready.then(() => ScrollTrigger.refresh());
  });
})();
