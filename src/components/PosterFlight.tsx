import { useLayoutEffect, useRef } from "react";
import type { MutableRefObject } from "react";
import gsap from "gsap";

// corners on screen: top left, top right, bottom left, bottom right
export type Wall = { quad: [number, number][]; show: (on: boolean) => void };

// CSS matrix that stretches a w x h box onto any four corners, keeping the perspective
function toQuad(w: number, h: number, [p0, p1, p3, p2]: number[][]) {
  const dx1 = p1[0] - p2[0], dx2 = p3[0] - p2[0], sx = p0[0] - p1[0] + p2[0] - p3[0];
  const dy1 = p1[1] - p2[1], dy2 = p3[1] - p2[1], sy = p0[1] - p1[1] + p2[1] - p3[1];
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den;
  const k = (dx1 * sy - sx * dy1) / den;
  const a = p1[0] - p0[0] + g * p1[0], b = p3[0] - p0[0] + k * p3[0];
  const d = p1[1] - p0[1] + g * p1[1], e = p3[1] - p0[1] + k * p3[1];
  return `matrix3d(${a / w},${d / w},0,${g / w},${b / h},${e / h},0,${k / h},0,0,1,0,${p0[0]},${p0[1]},0,1)`;
}

type Props = {
  src?: string;
  alt: string;
  wall: () => Wall | null;
  closeRef: MutableRefObject<((done: () => void) => void) | null>;
};

export default function PosterFlight({ src, alt, wall, closeRef }: Props) {
  const ref = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const overlay = el?.closest<HTMLElement>(".sqi");
    if (!el || !overlay) return;
    const rest = overlay.querySelectorAll(".sqi__backdrop, .entry__info, .sqi__close");
    const time = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 0.9;
    const state = { t: 0 }; // 0 = on the wall, 1 = in the overlay
    let from = wall();
    let dead = false;
    let closing = false;
    let tween: gsap.core.Tween | undefined;

    const fly = (to: number, done?: () => void) => {
      el.style.transform = "";
      const r = el.getBoundingClientRect();
      const flat = [[0, 0], [r.width, 0], [0, r.height], [r.width, r.height]];
      const start = from ? from.quad.map(([x, y]) => [x - r.left, y - r.top]) : flat;
      const draw = () => {
        const q = start.map((p, i) => p.map((v, j) => v + (flat[i][j] - v) * state.t));
        el.style.transform = toQuad(r.width, r.height, q);
        el.style.borderWidth = `${6 * state.t}px`; // the border grows as it leaves the wall
      };
      overlay.classList.add("is-flying");
      draw();
      tween?.kill();
      tween = gsap.to(state, {
        t: to,
        duration: time,
        ease: "power3.inOut",
        onUpdate: draw,
        onComplete: () => {
          overlay.classList.remove("is-flying");
          if (to === 1) el.style.transform = "";
          done?.();
        },
      });
    };

    gsap.set(rest, { opacity: 0 });
    el.style.opacity = "0";

    // wait for the picture, so the frame on the wall never flashes empty
    el.querySelector("img")?.decode().catch(() => {}).then(() => {
      if (dead || closing) return;
      el.style.opacity = "";
      from?.show(false);
      fly(1);
      gsap.to(rest, { opacity: 1, duration: time });
    });

    closeRef.current = (done) => {
      if (closing) return;
      closing = true;
      from?.show(true);
      from = wall(); // where the frame is now
      from?.show(false);
      gsap.to(rest, { opacity: 0, duration: time * 0.8 });
      fly(0, done);
    };

    return () => {
      dead = true;
      closeRef.current = null;
      tween?.kill();
      gsap.killTweensOf(rest);
      el.style.transform = "";
      from?.show(true);
    };
  }, []);

  return (
    <span className="entry__poster" ref={ref}>
      <img src={src} alt={alt} />
    </span>
  );
}