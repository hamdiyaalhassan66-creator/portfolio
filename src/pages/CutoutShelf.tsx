import { memo, useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode, RefObject } from "react";
import { Link } from "react-router-dom";
import { useNowPlaying } from "../hooks/useNowPlaying";
import "./CutoutShelf.css";
import { animate } from "animejs";

type Props = {
  headRef: RefObject<HTMLDivElement | null>; // the objects come out of this spot
  landRef: RefObject<number>; // 0..1, how far the portrait has settled
};

// listed in the order they come out
const ITEMS = [
  { id: "headphones", w: 9, size: [878, 900], alt: "Black over-ear headphones", tag: "[I LOVE MY HEADPHONES]" },
  { id: "mug", w: 8, size: [900, 811], alt: "White mug of coffee", tag: "[COFFEE]" },
  { id: "gameboy", w: 6, size: [563, 900], alt: "Game Boy running Tetris", tag: "[MY ALL-TIME FAVOURITE GAME]" },
  { id: "turntable", w: 10, size: [900, 810], to: "music", alt: "Turntable", tag: "[MUSIC]" },
  { id: "dumbbell", w: 10, size: [900, 417], alt: "10kg hex dumbbell", tag: "[I LOVE WORKING OUT]" },
  { id: "camera", w: 6.5, size: [535, 900], to: "photos", alt: "Compact camera showing a selfie of Dee", tag: "[PHOTOGRAPHS]" },
  { id: "vhs", w: 11, size: [900, 239], to: "films", alt: "VHS player", tag: "[FILMS]" },
  { id: "comic", w: 6.5, size: [470, 700], to: "books", alt: "Weak Hero volume one", tag: "[ILLUSTRATED BOOKS]" },
];

// objects with several pictures: how many each has (the original counts as the first)
const SWAPS: Record<string, number> = { dumbbell: 4, camera: 3, comic: 3 };
const SWAP_MS = 350; // while the cursor stays on one, it moves to the next picture this often (lower = faster)

// one change of picture, tweened with anime.js. The CSS only holds the starting look
const busy = new WeakMap<HTMLElement, { complete: () => unknown }[]>();
const tween = (ms: number, ease: string, frame: (t: number) => void) => {
  const o = { t: 0 };
  return animate(o, { t: 1, duration: ms, ease, onUpdate: () => frame(o.t), onComplete: () => frame(1) });
};
const pose = (img: HTMLElement | null | undefined, opacity: number, scale: number) => {
  if (!img) return;
  img.style.opacity = String(opacity);
  img.style.scale = String(scale);
};
function swapPicture(el: HTMLElement, id: string, from: number, to: number) {
  busy.get(el)?.forEach((a) => a.complete()); // a change that is still running jumps to its end first
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ms = (n: number) => (calm ? 1 : n);
  const runs: { complete: () => unknown }[] = [];

  if (id === "camera") {
    // three selfies in a ring: the current one slides out to the left, the next one slides in from the right
    const pics = Array.from(el.querySelectorAll<HTMLElement>(".fx--screen img")); // original, selfie 1, selfie 2
    const out = pics[from];
    const inn = pics[to];
    const prev = pics[(from + 2) % pics.length];
    const slide = (img: HTMLElement, a: number, b: number, t: number) => (img.style.translate = `${a + (b - a) * t}% 0`);
    runs.push(
      tween(ms(240), "outExpo", (t) => {
        slide(out, 0, -100, t);
        slide(inn, 100, 0, t);
        if (t === 1) prev.style.translate = "100% 0"; // the one waiting on the left goes round to the right, unseen
      }),
    );
  } else if (id === "dumbbell") {
    // dumbbell, kettlebell, jump rope, barbell: the old one shrinks away, the new one pops in
    const pics = [el.querySelector<HTMLElement>(":scope > img"), ...Array.from(el.querySelectorAll<HTMLElement>(".swap"))];
    runs.push(tween(ms(130), "inQuad", (t) => pose(pics[from], 1 - t, 1 - 0.15 * t)));
    runs.push(tween(ms(260), "outExpo", (t) => pose(pics[to], t, 0.85 + 0.15 * t)));
  } else {
    // book: the covers stack on top of the original, so only the new one fades in. Back to the first, they all fade out
    const covers = Array.from(el.querySelectorAll<HTMLElement>(".fx--cover img"));
    if (to === 0) runs.push(tween(ms(160), "inQuad", (t) => covers.forEach((c) => pose(c, 1 - t, 1))));
    else runs.push(tween(ms(260), "outExpo", (t) => pose(covers[to - 1], t, 0.92 + 0.08 * t)));
  }
  busy.set(el, runs);
}

// little overlays that play on hover, drawn in CSS (see CutoutShelf.css). The turntable has its own, inside Turntable()
const FX: Record<string, ReactNode> = {
  mug: (
    <span className="fx fx--steam" aria-hidden="true">
      <svg width="0" height="0" focusable="false" style={{ position: "absolute" }}>
        <filter id="vapour" x="-50%" y="-50%" width="200%" height="200%">
          <feTurbulence type="fractalNoise" baseFrequency="0.03 0.05" numOctaves="3" seed="4" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="16" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <i /><i /><i /><i /><i />
    </span>
  ),
  headphones: (
    <>
      <span className="fx fx--waves" aria-hidden="true"><i /><i /><i /><i /></span>
      <span className="fx fx--notes" aria-hidden="true"><i>♪</i><i>♫</i><i>♪</i></span>
    </>
  ),
  vhs: (
    <>
      <span className="fx fx--vhs" aria-hidden="true"><b /></span>
      <span className="fx fx--tape" aria-hidden="true">
        <img src="/cutouts/vhs-cassette.webp" alt="" width={900} height={133} loading="lazy" decoding="async" draggable={false} />
      </span>
    </>
  ),
  gameboy: (
    <span className="fx fx--tetris" aria-hidden="true"><i /><i /><i /></span>
  ),
  dumbbell: (
    <span className="fx fx--swap" aria-hidden="true">
      <img className="swap swap--kettlebell" src="/cutouts/kettlebell.webp" alt="" width={600} height={752} loading="lazy" decoding="async" draggable={false} />
      <img className="swap swap--rope" src="/cutouts/jump-rope.webp" alt="" width={700} height={645} loading="lazy" decoding="async" draggable={false} />
      <img className="swap swap--barbell" src="/cutouts/barbell.webp" alt="" width={900} height={220} loading="lazy" decoding="async" draggable={false} />
    </span>
  ),
  camera: (
    <span className="fx fx--screen" aria-hidden="true">
      <img className="o" src="/cutouts/camera-selfie-0.webp" alt="" width={370} height={514} loading="lazy" decoding="async" draggable={false} />
      <img className="a" src="/cutouts/camera-selfie-1.webp" alt="" width={500} height={889} loading="lazy" decoding="async" draggable={false} />
      <img className="b" src="/cutouts/camera-selfie-2.webp" alt="" width={500} height={889} loading="lazy" decoding="async" draggable={false} />
    </span>
  ),
  comic: (
    <span className="fx fx--cover" aria-hidden="true">
      <img className="a" src="/cutouts/comic-cover-2.webp" alt="" width={470} height={700} loading="lazy" decoding="async" draggable={false} />
      <img className="b" src="/cutouts/comic-cover-3.webp" alt="" width={470} height={700} loading="lazy" decoding="async" draggable={false} />
    </span>
  ),
};

// the arc, as fractions of the shelf: [x from the left, y from the top]
const PATH: [number, number][] = [
  [0.0, 0.78],
  [0.125, 0.62],
  [0.25, 0.5],
  [0.375, 0.41],
  [0.5, 0.38], // peak, dead centre
  [0.625, 0.41],
  [0.75, 0.5],
  [0.875, 0.62],
  [1.0, 0.78],
];
const MARGIN = 0.14; // how far past each screen edge the loop runs, so objects leave and enter off-screen
const SPAN = 1 + MARGIN * 2; // full loop length, in screen widths
const FILL = 0.6; // the objects take at most this share of the ring. On narrow screens the ring grows longer than the screen to keep this (lower = more spread out)
const BASE = 0.24;
const DROP = 0.05;
const ARC = 1.8; // size of the arch's height: 1 = as drawn, smaller = flatter and tighter
const ARC_MID = 0.4; // the height the arch shrinks toward, as a fraction of the shelf
const MAX_TILT = 0.5; // the most an object can lean, in radians (0.5 is about 30°). 0 = no rotation
const SCALE_PEAK = 0.95; // size at the top of the arc
const SCALE_EDGE = 1; // size at the two ends (1 = same, no growing)
const AUTO = 0.0002; // slow idle drift along the arc, per frame (0 = stands still until dragged)
const FRICTION = 0.95; // how quickly a flick slows down (closer to 1 = glides longer)

// smooth curve through PATH (Catmull-Rom), u runs 0..1
function curve(u: number): [number, number] {
  const n = PATH.length - 1;
  const f = Math.min(Math.max(u, 0), 1) * n;
  const i = Math.min(Math.floor(f), n - 1);
  const s = f - i;
  const p0 = PATH[Math.max(i - 1, 0)];
  const p1 = PATH[i];
  const p2 = PATH[i + 1];
  const p3 = PATH[Math.min(i + 2, n)];
  const cr = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (-a + c) * s + (2 * a - 5 * b + 4 * c - d) * s * s + (-a + 3 * b - 3 * c + d) * s * s * s);
  return [cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])];
}

// same curve, but carried straight on past both ends so objects can leave the screen
function onPath(v: number): [number, number] {
  if (v >= 0 && v <= 1) return curve(v);
  const e = v < 0 ? 0 : 1;
  const [x, y] = curve(e);
  const [x2, y2] = curve(e === 0 ? 0.01 : 0.99);
  const k = (v - e) / (e === 0 ? 0.01 : -0.01);
  return [x + (x2 - x) * k, y + (y2 - y) * k];
}

// same timings the 3D models used
const LAND_AT = 0.85;
const REVEAL_AT = 0.02;
const STAGGER = 0.03;
const REVEAL_SPEED = 0.16;
const ARRIVE_EASE = 0.16;

// tonearm angles in degrees (0 = resting, as photographed)
const ARM_START = 14;
const ARM_END = 30;

function Turntable() {
  const now = useNowPlaying();
  const playing = !!now?.playing;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [playing]);
  const prog = playing && now?.duration
    ? Math.min(Math.max(((now.progress ?? 0) + Date.now() - now.at) / now.duration, 0), 1)
    : 0;
  const arm = playing ? ARM_START + (ARM_END - ARM_START) * prog : 0;

  return (
    <span className={playing ? "deck is-playing" : "deck"}>
      <img src="/cutouts/turntable-base.webp" alt="Turntable" width={900} height={810} loading="lazy" decoding="async" draggable={false} />
      <span className="deck__disc" aria-hidden="true">
        <span className="deck__art" style={now?.cover ? { backgroundImage: `url("${now.cover}")` } : undefined} />
      </span>
      <img className="deck__arm" src="/cutouts/turntable-arm.webp" alt="" loading="lazy" decoding="async" draggable={false} style={playing ? { transform: `rotate(${arm}deg)` } : undefined} />
      {playing && (
        <span className="deck__song">
          Now playing: {now?.title}, {now?.artist}
        </span>
      )}
    </span>
  );
}

function CutoutShelf({ headRef, landRef }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const refs = useRef<(HTMLElement | null)[]>([]);
  const moved = useRef(false); // true while a drag is going on, so letting go doesn't open a link

  useEffect(() => {
    const root = rootRef.current;
    const head = headRef.current;
    if (!root || !head) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const touch = window.matchMedia("(hover: none)");
    let liveI = -1; // touch screens: the object at the top of the arc
    const timers = new Map<string, number>();

    // data-step is the picture currently showing. The CSS reads it. It is never reset, so the last picture stays
    const setLive = (el: HTMLElement | null | undefined, on: boolean) => {
      const id = el?.dataset.id;
      const n = id ? SWAPS[id] : 0;
      if (!el || !id || !n) return;
      window.clearInterval(timers.get(id));
      timers.delete(id);
      if (!on) return;
      const next = () => {
        const from = Number(el.dataset.step) || 0;
        const to = (from + 1) % n;
        el.dataset.step = String(to);
        swapPicture(el, id, from, to);
      };
      next(); // changes as soon as the cursor lands
      timers.set(id, window.setInterval(next, SWAP_MS));
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || root.classList.contains("is-dragging")) return;
      const el = (e.target as HTMLElement).closest<HTMLElement>(".cut");
      if (el && !el.contains(e.relatedTarget as Node)) setLive(el, true);
    };
    const out = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const el = (e.target as HTMLElement).closest<HTMLElement>(".cut");
      if (el && !el.contains(e.relatedTarget as Node)) setLive(el, false);
    };
    const rvs = ITEMS.map(() => 0);
    let arrive = 0;
    let spin = 0; // how far the ring has turned, in radians
    let vel = 0; // current turning speed, radians per frame
    let held = false;
    let raf = 0;
    let last = 0;

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const s = last ? Math.min((t - last) / 16.67, 2) : 1;
      last = t;

      const calm = still.matches; // reduced motion: no fly-out, no drift
      const goalAll = calm || (landRef.current ?? 0) > LAND_AT ? 1 : 0;
      arrive = calm ? goalAll : arrive + (goalAll - arrive) * Math.min(ARRIVE_EASE * s, 1);

      if (!held) {
        vel *= Math.pow(FRICTION, s);
        if (Math.abs(vel) < 0.00005) vel = 0;
        spin += (calm ? vel : vel + AUTO) * s;
      }

      const rr = root.getBoundingClientRect();
      const hr = head.getBoundingClientRect();
      const ox = hr.left + hr.width / 2 - rr.left; // where they fly out of
      const oy = hr.top + hr.height / 2 - rr.top;
      let best = -1; // the object closest to the top of the arc
      let bestD = 9;
      // equal gaps between the objects' edges: the centres are spaced by the objects' widths, not by a fixed step
      const ws = refs.current.map((el) => (el ? el.offsetWidth / rr.width : 0));
      const sum = ws.reduce((a, b) => a + b, 0);
      const span = Math.max(SPAN, sum / FILL); // the ring length, in screen widths
      const margin = (span - 1) / 2; // how far past each screen edge it runs
      const gap = (span - sum) / ws.length;
      let at = 0;
      const off = ws.map((w, i) => (at += i ? ws[i - 1] / 2 + gap + w / 2 : w / 2 + gap / 2));

      refs.current.forEach((el, i) => {
        if (!el) return;
        const goal = calm || arrive > REVEAL_AT + i * STAGGER ? 1 : 0;
        rvs[i] += (goal - rvs[i]) * Math.min(REVEAL_SPEED * s, 1);
        if (Math.abs(goal - rvs[i]) < 0.001) rvs[i] = goal;
        const rv = rvs[i];
        const v = -margin + ((((BASE + off[i] + spin) % span) + span) % span); // loops from -margin to 1 + margin
        if (rv > 0.9 && Math.abs(v - 0.5) < bestD) {
          bestD = Math.abs(v - 0.5);
          best = i;
        }
        const [px, py] = onPath(v);
        const x = ox + (px * rr.width - ox) * rv;
        const flat = Math.min(1, rr.width / rr.height); // 1 on wide screens. Narrower than tall = a flatter, wider arc
        const arcY = ARC_MID + (py - ARC_MID) * ARC * flat + DROP;
        const y = oy + (arcY * rr.height - oy) * rv;
        const size = SCALE_PEAK + (SCALE_EDGE - SCALE_PEAK) * Math.min(Math.abs(2 * v - 1), 1);
        const k = size * (0.45 + 0.55 * rv);
        const lean = Math.atan2(x - ox, Math.max(oy - y, rr.height * 0.4)); // soft angle toward the portrait, never flips
        const tilt = Math.max(-MAX_TILT, Math.min(MAX_TILT, lean)) * rv;
        el.style.setProperty("--tilt", `${tilt}rad`);
        el.style.transform = `translate3d(${x - el.offsetWidth / 2}px, ${y - el.offsetHeight / 2}px, 0) scale(${k}) rotate(${tilt}rad)`;
        el.style.opacity = String(Math.min(rv * 2, 1));
        el.style.pointerEvents = rv > 0.9 ? "auto" : "none";
        el.style.zIndex = String(Math.round(Math.min(Math.max(v, 0), 1) * 10));
      });
      if (touch.matches && best !== liveI) {
        setLive(refs.current[liveI], false);
        liveI = best;
        setLive(refs.current[liveI], true);
      }
      refs.current.forEach((el, i) => el?.classList.toggle("is-live", touch.matches && i === best));
    };

    // drag any object to turn the whole ring, a flick keeps it gliding
    const down = (e: PointerEvent) => {
      if (e.button !== 0 || !(e.target as HTMLElement).closest(".cut, .shelf__zone")) return;
      held = true;
      vel = 0;
      moved.current = false;
      root.classList.add("is-dragging");
      let lx = e.clientX;
      let lt = e.timeStamp;
      let dist = 0;
      const move = (m: PointerEvent) => {
        const dx = m.clientX - lx;
        lx = m.clientX;
        dist += Math.abs(dx);
        if (dist > 5) moved.current = true;
        const d = dx / root.clientWidth;
        spin += d;
        const dt = Math.max(m.timeStamp - lt, 1);
        lt = m.timeStamp;
        vel = 0.6 * vel + 0.4 * (d / (dt / 16.67));
      };
      const up = () => {
        held = false;
        root.classList.remove("is-dragging");
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", up);
        window.setTimeout(() => (moved.current = false), 50);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", up);
    };
    root.addEventListener("pointerdown", down);
    root.addEventListener("pointerover", over, { passive: true });
    root.addEventListener("pointerout", out, { passive: true });

    // the loop only runs while the shelf is near the screen
    const io = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf);
      last = 0;
      if (e.isIntersecting) raf = requestAnimationFrame(frame);
    }, { rootMargin: "200px 0px" });
    io.observe(root);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      root.removeEventListener("pointerdown", down);
      root.removeEventListener("pointerover", over);
      root.removeEventListener("pointerout", out);
      timers.forEach((t) => window.clearInterval(t));
    };
  }, [headRef, landRef]);

  return (
    <div
      className="shelf"
      ref={rootRef}
      onClickCapture={(e) => {
        if (moved.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <span className="shelf__zone" aria-hidden="true" />
      {ITEMS.map((it, i) => {
        const props = {
          className: `cut cut--${it.id}`,
          style: { "--w": it.w } as CSSProperties,
          "data-id": it.id,
          draggable: false,
          onDragStart: (e: React.DragEvent) => e.preventDefault(),
          ref: (el: HTMLElement | null) => {
            refs.current[i] = el;
          },
        };
        const body = (
          <>
            {it.id === "turntable" ? (
              <Turntable />
            ) : (
              <img src={`/cutouts/${it.id}.webp`} alt={it.alt} width={it.size[0]} height={it.size[1]} loading="lazy" decoding="async" draggable={false} />
            )}
            {FX[it.id]}
          </>
        );
        return it.to ? (
          <Link key={it.id} {...props} to="/info/lore" state={{ category: it.to }} aria-label={`My ${it.to} in The Lore`}>{body}</Link>
        ) : (
          <div key={it.id} {...props}>{body}</div>
        );
      })}
    </div>
  );
}

export default memo(CutoutShelf);