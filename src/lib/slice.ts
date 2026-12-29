// the opening, in % of the screen, traced from the Figma mockup
const XS = [0, 8, 19, 29, 38, 50, 61, 69, 76, 84, 92, 100];
const TOP = [65.1, 64.6, 62.4, 58.4, 52.8, 46.2, 43.2, 41.7, 41.5, 42.2, 44.2, 46.8];
const BOTTOM = [65.6, 67, 67.7, 66.8, 65, 61.7, 58.8, 57.1, 57, 57.7, 59.4, 61.4];

const SWEEP = 600; // ms for the cut to travel from right to left
const OPEN = 600; // ms for each point to spring open after the cut passes it
const FLY_AT = 720; // ms before the halves leave (the slice takes 600)
const FLY = 850; // ms to leave the screen
const RIPPLE = 4; // size of the fabric wave, in % of screen height
const DROOP = 10; // how far the ends trail behind

// turns the traced points into a smooth curve
const smooth = (ys: number[]) => {
  const out: number[][] = [];
  for (let i = 0; i < XS.length - 1; i++) {
    const p0 = ys[i - 1] ?? ys[i], p1 = ys[i], p2 = ys[i + 1], p3 = ys[i + 2] ?? p2;
    for (let s = 0; s < 4; s++) {
      const t = s / 4;
      const y = 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3);
      out.push([XS[i] + (XS[i + 1] - XS[i]) * t, y]);
    }
  }
  out.push([100, ys[ys.length - 1]]);
  return out;
};
const UPPER = smooth(TOP);
const LOWER = smooth(BOTTOM);

// lower the 6 for more bounce, raise the 10 for a faster wobble
const spring = (p: number) => (p >= 1 ? 1 : 1 - Math.exp(-6 * p) * Math.cos(10 * p));

export function slice(root: HTMLElement) {
  const top = root.querySelector<HTMLElement>(".loader__paper.is-top");
  const bottom = root.querySelector<HTMLElement>(".loader__paper.is-bottom");
  if (!top || !bottom) return () => {};
  let raf = 0;
  const t0 = performance.now();

  const draw = (now: number) => {
    const t = Math.max(now - t0, 0);
    const f = Math.min(Math.max((t - FLY_AT) / FLY, 0), 1); // 0 = still, 1 = gone
    const away = f * (2 - f); // starts fast, slows as it leaves
    const loose = Math.min(f * 4, 1); // the wobble fades in as the cloth comes free
    const upper: string[] = [];
    const lower: string[] = [];

    UPPER.forEach(([x, a], i) => {
      const b = LOWER[i][1];
      const mid = (a + b) / 2;
      const p = Math.min(Math.max((t - (1 - x / 100) * SWEEP) / OPEN, 0), 1);
      const s = spring(p);
      const wave = (shift: number) => loose * RIPPLE * Math.sin((x / 100) * Math.PI * 3 - f * 14 + shift);
      const droop = DROOP * Math.sin(Math.PI * f) * ((x - 50) / 50) ** 2;
      upper.push(`${x}% calc(${mid + (a - mid) * s + wave(0) + droop}% + ${p ? 0 : 1}px)`); // 1px overlap where still uncut
      lower.push(`${x}% ${mid + (b - mid) * s + wave(1.8) - droop}%`);
    });

    const sway = Math.sin(f * 11) * 4 * (1 - f); // degrees
    top.style.clipPath = `polygon(0 0, 100% 0, ${upper.reverse().join(",")})`;
    bottom.style.clipPath = `polygon(${lower.join(",")}, 100% 100%, 0 100%)`;
    top.style.transform = `translateY(${-85 * away}%) skewY(${sway}deg)`;
    bottom.style.transform = `translateY(${75 * away}%) skewY(${-sway}deg)`;
    if (t < FLY_AT + FLY) raf = requestAnimationFrame(draw);
  };
  draw(t0);
  return () => cancelAnimationFrame(raf);
}