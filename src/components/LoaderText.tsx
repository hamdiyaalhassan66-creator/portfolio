import { useEffect, useRef } from "react";

const DURATION = 900; // ms the letters take to form
const DELAY = 200;
// blur = blobbiness, warp = liquid distortion; the portrait needs more of both
const FILTERS = [
  { id: "loader-liquid", blur: 3.5, warp: 28, noise: "0.025 0.045", edge: "14 -4" },
  { id: "loader-liquid-face", blur: 9, warp: 90, noise: "0.008 0.014", edge: "18 -7" },
];

export function LiquidFilter({ play, onDone }: { play: boolean; onDone: () => void }) {
  const svg = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!play) return;
    let raf = 0;
    const t0 = performance.now() + DELAY;
    const frame = (now: number) => {
      const t = Math.min(Math.max((now - t0) / DURATION, 0), 1);
      const k = 1 - t * t * (3 - 2 * t); // 1 = liquid, 0 = formed
      svg.current?.querySelectorAll("filter").forEach((f, i) => {
        f.querySelector("feGaussianBlur")?.setAttribute("stdDeviation", String(FILTERS[i].blur * k));
        f.querySelector("feDisplacementMap")?.setAttribute("scale", String(FILTERS[i].warp * k));
      });
      if (t < 1) raf = requestAnimationFrame(frame);
      else onDone();
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [play, onDone]);

  return (
    <svg ref={svg} width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
      {FILTERS.map((f) => (
        <filter key={f.id} id={f.id} x="-30%" y="-60%" width="160%" height="220%">
          <feTurbulence type="fractalNoise" baseFrequency={f.noise} numOctaves="1" seed="4" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale={f.warp} xChannelSelector="R" yChannelSelector="G" />
          <feGaussianBlur stdDeviation={f.blur} />
          <feColorMatrix values={`1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${f.edge}`} />
        </filter>
      ))}
    </svg>
  );
}