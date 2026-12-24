import { gsap } from "gsap";

/** Máy ở một trạm. Dùng chung cho lúc cuộn tới và lúc trỏ chuột. */
export function machine(station: Element) {
  const q = gsap.utils.selector(station);
  const tl = gsap.timeline({ paused: true });
  const has = (s: string) => q(s).length > 0;
  if (has(".belt")) tl.from(q(".belt"), { x: -170, duration: 0.9, ease: "power1.inOut" }, 0).fromTo(q(".arm"), { y: -34 }, { y: 0, duration: 0.3 }, 0.8);
  if (has(".rot")) {
    tl.fromTo(q(".rot"), { scaleX: 1, transformOrigin: "50% 50%" }, { scaleX: -1, duration: 0.45, repeat: 1, yoyo: true, ease: "sine.inOut" }, 0);
    tl.from(q(".drop"), { y: -26, scale: 0.2, transformOrigin: "50% 0%", duration: 0.5, ease: "power2.in" }, 0.3);
  }
  if (has(".rope")) tl.fromTo(q(".rope"), { rotation: -16, transformOrigin: "0% 100%" }, { rotation: 0, duration: 0.9, ease: "elastic.out(1,0.4)" }, 0);
  if (has(".needle")) tl.fromTo(q(".needle"), { rotation: -130, svgOrigin: "465 334" }, { rotation: 0, svgOrigin: "465 334", duration: 1, ease: "elastic.out(1,0.55)" }, 0);
  if (has(".lock")) tl.fromTo(q(".lock"), { rotation: -28, transformOrigin: "50% 50%" }, { rotation: 0, duration: 0.7, ease: "elastic.out(1,0.35)" }, 0);
  if (has(".flake")) tl.fromTo(q(".flake"), { rotation: -120, transformOrigin: "50% 50%" }, { rotation: 0, duration: 0.9, ease: "power2.out" }, 0);
  if (has(".robot")) tl.fromTo(q(".robot"), { rotation: 9, svgOrigin: "850 60" }, { rotation: 0, svgOrigin: "850 60", duration: 0.7, ease: "power2.inOut" }, 0);
  if (has(".led")) tl.fromTo(q(".led"), { opacity: 0.2 }, { opacity: 1, duration: 0.15, stagger: { each: 0.03, from: "random" } }, 0);
  tl.fromTo(q(".tag"), { scale: 0, transformOrigin: "40% 40%" }, { scale: 1, duration: 0.45, ease: "back.out(2)" }, 0.45);
  return tl.progress(1);
}
