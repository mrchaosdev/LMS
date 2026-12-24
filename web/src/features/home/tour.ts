import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

type Station = { el: HTMLElement; tl: gsap.core.Timeline };

/** Đi một vòng: ghim trang, cuộn dọc thành bước ngang. Trả về hàm hoàn tác. */
export function walkTour(root: HTMLElement, stations: Station[]) {
  const walk = root.querySelector<HTMLElement>(".walk");
  const track = walk?.querySelector<HTMLElement>(".track");
  const rail = walk?.querySelector<HTMLElement>(".rail");
  if (!walk || !track || !rail) return undefined;

  const links = [...rail.querySelectorAll("a")];
  // Một ngày đánh giá: sáng, trưa, chiều.
  const token = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(`--color-${name}`).trim();
  const sky = gsap.utils.interpolate([token("selected"), token("noon"), token("dusk")]);

  walk.classList.add("walking");
  const ctx = gsap.context(() => {
    const dist = () => track.scrollWidth - window.innerWidth;
    const step = (x: number) => {
      const a = Math.sin(x / 34) * 24;
      gsap.set(".walker .back", { rotation: a, svgOrigin: "-6 -92" });
      gsap.set(".walker .front", { rotation: -a, svgOrigin: "5 -92" });
      gsap.set(".walker", { y: -Math.abs(Math.cos(x / 34)) * 5 });
    };
    const update = (progress: number) => {
      const x = progress * dist();
      step(progress === 0 || progress === 1 ? 0 : x);
      gsap.set(rail, { x });
      walk.style.backgroundColor = sky(progress);
      const eye = window.innerWidth * 0.62;
      let current = -1;
      stations.forEach((s, i) => {
        if (s.el.offsetLeft - x < eye) current = i;
      });
      links.forEach((l, i) => (i === current ? l.setAttribute("aria-current", "true") : l.removeAttribute("aria-current")));
    };
    const pan = gsap.to(track, {
      x: () => -dist(),
      ease: "none",
      scrollTrigger: {
        trigger: walk,
        pin: true,
        start: "top top",
        end: () => "+=" + dist() * 0.85,
        scrub: 0.4,
        invalidateOnRefresh: true,
        onRefresh: (self) => update(self.progress),
      },
      onUpdate() {
        update(this.progress());
      },
    });
    stations.forEach((s) =>
      ScrollTrigger.create({ trigger: s.el, containerAnimation: pan, start: "left 60%", onEnter: () => s.tl.restart(), onEnterBack: () => s.tl.restart() }),
    );
  }, root);

  const scrollToStation = (i: number, behavior: ScrollBehavior) => {
    const pin = ScrollTrigger.getAll().find((s) => s.pin === walk);
    const station = stations[i];
    if (!pin || !station) return;
    const dist = track.scrollWidth - window.innerWidth;
    const x = Math.min(dist, station.el.offsetLeft - window.innerWidth * 0.19);
    window.scrollTo({ top: pin.start + (x / dist) * (pin.end - pin.start), behavior });
  };
  const click = (event: MouseEvent) => {
    const id = (event.target as Element).closest('a[href^="#"]')?.getAttribute("href")?.slice(1);
    const i = id === "linh-vuc" ? 0 : stations.findIndex((s) => s.el.id === id);
    if (i < 0) return;
    event.preventDefault();
    scrollToStation(i, "smooth");
  };
  // Dùng bàn phím: tiêu điểm vào trạm nào thì đi tới trạm đó.
  const focus = (event: FocusEvent) => {
    const target = event.target as Element;
    const i = stations.findIndex((s) => s.el === target.closest(".st"));
    if (i < 0 || !target.matches(":focus-visible")) return;
    walk.scrollLeft = 0;
    scrollToStation(i, "auto");
  };
  document.addEventListener("click", click);
  walk.addEventListener("focusin", focus);
  void document.fonts.ready.then(() => ScrollTrigger.refresh());

  return () => {
    document.removeEventListener("click", click);
    walk.removeEventListener("focusin", focus);
    ctx.revert();
    walk.classList.remove("walking");
    walk.style.backgroundColor = "";
    gsap.set(rail, { clearProps: "transform" });
    links.forEach((l) => l.removeAttribute("aria-current"));
  };
}
