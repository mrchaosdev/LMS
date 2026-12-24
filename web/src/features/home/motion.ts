import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { machine } from "./machine";
import { walkTour } from "./tour";

gsap.registerPlugin(ScrollTrigger);

const MOTION = "(prefers-reduced-motion: no-preference)";

/** HTML đã ở trạng thái cuối. Lỗi ở đây thì hoàn tác hết, trang vẫn đủ chữ và nút. */
export function playHome(root: HTMLElement) {
  const mm = gsap.matchMedia(root);
  try {
    mm.add(MOTION, () => {
      gsap.from(".hero .rise", { yPercent: 105, duration: 0.9, stagger: 0.12, ease: "power3.out" });
      gsap.from(".hero .sun", { y: 220, duration: 1.4, ease: "power2.out" });
      const stations = gsap.utils.toArray<HTMLElement>(".st", root).map((el) => {
        const tl = machine(el);
        const replay = () => {
          if (!tl.isActive()) tl.restart();
        };
        el.addEventListener("mouseenter", replay);
        return { el, tl, replay };
      });
      gsap.from(".biz .hi", { y: -60, opacity: 0, duration: 0.4, ease: "bounce.out", stagger: 0.035, scrollTrigger: { trigger: ".biz .rack", start: "top 80%" } });
      gsap.fromTo(".cert", { rotation: -10 }, { rotation: 0, ease: "none", scrollTrigger: { trigger: ".ver", start: "top bottom", end: "center center", scrub: true } });

      const tour = window.matchMedia("(min-width: 1180px) and (min-height: 720px)");
      let stop: (() => void) | undefined;
      const sync = () => {
        stop?.();
        stop = tour.matches ? walkTour(root, stations) : undefined;
      };
      sync();
      // Lọc lịch làm trang ngắn hoặc dài ra: tính lại mốc cuộn, nếu không hoạt cảnh bên dưới không chạy.
      const resized = new ResizeObserver(() => ScrollTrigger.refresh());
      root.querySelectorAll(".sched, .br").forEach((el) => resized.observe(el));
      tour.addEventListener("change", sync);
      return () => {
        tour.removeEventListener("change", sync);
        resized.disconnect();
        stop?.();
        stations.forEach((s) => s.el.removeEventListener("mouseenter", s.replay));
      };
    });
  } catch (error) {
    mm.revert();
    console.error(error);
  }
  // Đến từ trang khác bằng /#lich: phần này vẽ sau khi trình duyệt đã thử cuộn.
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  return () => mm.revert();
}
