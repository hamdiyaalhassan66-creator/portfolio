import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent as RPointerEvent } from "react";
import "./PeelSticker.css";

export type Spot = { x: number; y: number; rot: number }; // x, y: % of the field, rot: degrees

type Props = {
  src: string; // transparent WebP/PNG, path starting with "/" or a full URL
  label: string; // spoken by screen readers, e.g. "Camera sticker"
  home: Spot;
  width?: string;
  ratio?: number; // width / height, read from the image when it loads
};
type Drag = { id: number; x0: number; y0: number; dx: number; dy: number; moved: boolean; locked: boolean; q: number; calm: boolean };
type Mark = Spot & { id: number };

const CAP = 0.82; // how far it peels (share of its length along the pull) before it comes off
const GRAB = 4; // px of movement before a press counts as a pull
const KEEP = 0.35; // pulled less than this share and it sticks back where it was
const DEG = Math.PI / 180;
const BIG = 4000; // the clip polygons are this long, so they always cover the sticker
const ease = {
  io: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: (t: number) => 1 - Math.pow(1 - t, 3),
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), Math.max(a, b));
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};
const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function PeelSticker({ src, label, home, width = "clamp(96px, 12vw, 190px)", ratio: r0 = 1 }: Props) {
  const [ratio, setRatio] = useState(r0);
  const [mark, setMark] = useState<Mark | null>(null); // the silhouette it leaves behind
  const markRef = useRef<Mark | null>(null);
  const body = useRef<HTMLButtonElement>(null);
  const stuck = useRef<HTMLSpanElement>(null);
  const flap = useRef<HTMLSpanElement>(null);
  const creaseG = useRef<HTMLSpanElement>(null);
  const flapG = useRef<HTMLSpanElement>(null);
  const spot = useRef<Spot>(home);
  const token = useRef(0); // a newer animation cancels the older one
  const busy = useRef(false); // true while it is being laid down
  const drag = useRef<Drag | null>(null);
  const xNow = useRef(0); // how far the fold is from the back edge right now (px)
  const geo = useRef({ ux: 0.7071, uy: 0.7071, bu: 0, L: 1 }); // pull direction, back edge, length along the pull

  const showMark = (m: Mark | null) => {
    markRef.current = m;
    setMark(m);
  };

  const place = (s: Spot) => {
    const b = body.current;
    if (!b) return;
    b.style.left = `${s.x}%`;
    b.style.top = `${s.y}%`;
    b.style.rotate = `${s.rot}deg`;
  };

  // u = the direction of the pull, in the sticker's own axes. The fold line is square to it and sweeps along it
  const aim = (ux: number, uy: number) => {
    const b = body.current;
    if (!b) return;
    const w = b.offsetWidth;
    const h = b.offsetHeight;
    const t = [0, w * ux, h * uy, w * ux + h * uy]; // the four corners, measured along u
    const bu = Math.min(...t);
    geo.current = { ux, uy, bu, L: Math.max(...t) - bu };
  };

  // x = how far the fold has travelled from the back edge. 0 = fully stuck
  const setPeel = (x: number, lift = Math.min(1, x / 40)) => {
    const b = body.current;
    const s = stuck.current;
    const f = flap.current;
    const cg = creaseG.current;
    const fg = flapG.current;
    if (!b || !s || !f || !cg || !fg) return;
    xNow.current = x;
    if (x <= 0.5) {
      b.classList.add("is-flat");
      s.style.clipPath = "";
      return;
    }
    const { ux, uy, bu } = geo.current;
    const vx = -uy;
    const vy = ux;
    const F = bu + x; // the fold line: every point with (x, y) . u = F
    const px = F * ux;
    const py = F * uy;
    const deg = Math.atan2(uy, ux) / DEG;
    const poly = (k: number) =>
      `polygon(${px + BIG * vx}px ${py + BIG * vy}px, ${px + BIG * vx + k * BIG * ux}px ${py + BIG * vy + k * BIG * uy}px, ${px - BIG * vx + k * BIG * ux}px ${py - BIG * vy + k * BIG * uy}px, ${px - BIG * vx}px ${py - BIG * vy}px)`;
    b.classList.remove("is-flat");
    b.style.setProperty("--lift", String(Math.min(1, Math.max(0, lift))));
    s.style.clipPath = poly(1); // the part still stuck: ahead of the fold
    f.style.clipPath = poly(-1); // the lifted part: behind the fold
    f.style.transform = `matrix(${1 - 2 * ux * ux},${-2 * ux * uy},${-2 * ux * uy},${1 - 2 * uy * uy},${2 * F * ux},${2 * F * uy})`; // mirrored across the fold
    cg.style.transform = `translate(${px}px,${py}px) rotate(${deg}deg) translate(0px,-3000px)`; // shadow on the stuck part, just past the fold
    fg.style.transform = `translate(${px}px,${py}px) rotate(${deg}deg) translate(-90px,-3000px)`; // shading on the paper back, just before the fold
  };

  const run = (ms: number, step: (t: number) => void) =>
    new Promise<boolean>((done) => {
      const id = ++token.current;
      const t0 = performance.now();
      const frame = (now: number) => {
        if (id !== token.current) return done(false);
        const t = Math.min((now - t0) / ms, 1);
        step(t);
        if (t < 1) requestAnimationFrame(frame);
        else done(true);
      };
      requestAnimationFrame(frame);
    });

  const commit = (to: Spot) => {
    const b = body.current;
    if (!b) return;
    place(to);
    spot.current = to;
    b.style.translate = "";
    b.style.scale = "";
    b.style.zIndex = "";
    b.style.willChange = "";
    b.classList.remove("is-drag");
    setPeel(0);
    busy.current = false;
  };

  useLayoutEffect(() => {
    place(home);
    return () => {
      token.current++;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => void token.current++, []);

  // mouse hover: the corner nearest the cursor lifts a little
  const hoverIn = (e: RPointerEvent<HTMLButtonElement>) => {
    const b = body.current;
    if (!b || e.pointerType !== "mouse" || busy.current || drag.current || still()) return;
    const w = b.offsetWidth;
    const h = b.offsetHeight;
    const r = b.getBoundingClientRect();
    const a = spot.current.rot * DEG;
    const cx = e.clientX - (r.left + r.width / 2);
    const cy = e.clientY - (r.top + r.height / 2);
    const lx = cx * Math.cos(a) + cy * Math.sin(a) + w / 2;
    const ly = -cx * Math.sin(a) + cy * Math.cos(a) + h / 2;
    const ex = lx < w / 2 ? 0 : w;
    const ey = ly < h / 2 ? 0 : h;
    const n = Math.hypot(w / 2 - ex, h / 2 - ey) || 1;
    aim((w / 2 - ex) / n, (h / 2 - ey) / n); // from that corner towards the middle
    const x0 = xNow.current;
    const x1 = Math.min(26, geo.current.L * 0.18);
    void run(220, (t) => setPeel(mix(x0, x1, ease.out(t))));
  };
  const hoverOut = (e: RPointerEvent<HTMLButtonElement>) => {
    if (e.pointerType !== "mouse" || busy.current || drag.current || xNow.current <= 0) return;
    const x0 = xNow.current;
    void run(200, (t) => setPeel(mix(x0, 0, ease.out(t))));
  };

  // press anywhere on the sticker and pull: the fold follows the cursor
  const down = (e: RPointerEvent<HTMLButtonElement>) => {
    const b = body.current;
    if (!b || busy.current || (e.pointerType === "mouse" && e.button !== 0)) return;
    token.current++; // stops the hover curl
    setPeel(0);
    try {
      b.setPointerCapture(e.pointerId);
    } catch {}
    drag.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, moved: false, locked: false, q: 0, calm: still() };
  };

  const move = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    const b = body.current;
    if (!d || !b || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x0;
    const dy = e.clientY - d.y0;
    const dist = Math.hypot(dx, dy);
    if (!d.moved) {
      if (dist < GRAB) return;
      d.moved = true;
      b.classList.add("is-drag");
      b.style.zIndex = "30";
      b.style.willChange = "translate, rotate, scale";
      d.q = 0;
      showMark({ ...spot.current, id: performance.now() }); // the silhouette stays where it was stuck
    }
    d.dx = dx;
    d.dy = dy;
    if (d.calm) {
      d.q = 1;
      b.style.translate = `${dx}px ${dy}px`; // reduced motion: it just moves, no fold
      return;
    }
    const a = spot.current.rot * DEG;
    const lx = dx * Math.cos(a) + dy * Math.sin(a); // the movement in the sticker's own axes
    const ly = -dx * Math.sin(a) + dy * Math.cos(a);
    if (!d.locked) aim(lx / dist, ly / dist); // the fold turns with the cursor until it is well under way
    const L = geo.current.L;
    const q = Math.min(1, dist / (0.9 * L)); // 0 = stuck, 1 = peeled as far as it goes
    if (q >= 0.5) d.locked = true;
    d.q = q;
    const m = smooth(0.55, 1, q); // once it is mostly peeled, the sticker itself starts to follow the cursor
    b.style.translate = `${dx * m}px ${dy * m}px`;
    b.style.scale = String(1 + 0.05 * q);
    setPeel(CAP * L * ease.io(q), q);
  };

  const settle = async (d: Drag, prev: Mark | null) => {
    const b = body.current;
    const P = b?.offsetParent as HTMLElement | null;
    if (!b || !P) return;
    busy.current = true;
    const w = b.offsetWidth;
    const h = b.offsetHeight;
    const from = { ...spot.current };
    const m = d.calm ? 1 : smooth(0.55, 1, d.q);
    const tx0 = d.dx * m;
    const ty0 = d.dy * m;
    const x0 = xNow.current;
    const s0 = d.calm ? 1 : 1 + 0.05 * d.q;
    const stay = (!d.calm && d.q < KEEP) || Math.hypot(tx0, ty0) < 24;

    if (stay) {
      // not pulled far enough: it sticks back down where it was
      if (!d.calm)
        await run(260, (t) => {
          const e = ease.out(t);
          setPeel(mix(x0, 0, e), mix(d.q, 0, e));
          b.style.translate = `${tx0 * (1 - e)}px ${ty0 * (1 - e)}px`;
          b.style.scale = String(mix(s0, 1, e));
        });
      commit(from);
      showMark(prev);
      return;
    }

    // it sticks down where it was let go, kept inside the field
    const wp = (w / P.clientWidth) * 100;
    const hp = (h / P.clientHeight) * 100;
    const to: Spot = {
      x: clamp(from.x + (tx0 / P.clientWidth) * 100, 1, 99 - wp),
      y: clamp(from.y + (ty0 / P.clientHeight) * 100, 1, 99 - hp),
      rot: from.rot + (Math.random() - 0.5) * 16,
    };
    if (d.calm) return commit(to);
    const tx = ((to.x - from.x) / 100) * P.clientWidth;
    const ty = ((to.y - from.y) / 100) * P.clientHeight;
    const ok = await run(560, (t) => {
      const e = ease.io(t);
      const o = ease.out(t);
      b.style.translate = `${mix(tx0, tx, e)}px ${mix(ty0, ty, e)}px`;
      b.style.rotate = `${mix(from.rot, to.rot, e)}deg`;
      b.style.scale = String(mix(s0, 1, o));
      setPeel(mix(x0, 0, o), mix(d.q, 0, o)); // the fold unrolls as it lands
    });
    if (ok) commit(to);
  };

  const up = (e: RPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    const b = body.current;
    if (!d || !b || e.pointerId !== d.id) return;
    drag.current = null;
    if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
    if (!d.moved) return;
    void settle(d, prevMark.current);
  };
  const prevMark = useRef<Mark | null>(null);
  const downWithMark = (e: RPointerEvent<HTMLButtonElement>) => {
    prevMark.current = markRef.current;
    down(e);
  };

  // keyboard: Enter or Space peels it off by itself and sticks it somewhere else
  const autoPeel = async () => {
    const b = body.current;
    const P = b?.offsetParent as HTMLElement | null;
    if (!b || !P || busy.current) return;
    busy.current = true;
    token.current++;
    setPeel(0);
    aim(0.7071, 0.7071);
    const L = geo.current.L;
    const from = { ...spot.current };
    const wp = (b.offsetWidth / P.clientWidth) * 100;
    const hp = (b.offsetHeight / P.clientHeight) * 100;
    let to: Spot = from;
    for (let i = 0; i < 10; i++) {
      to = { x: 2 + Math.random() * Math.max(0, 96 - wp), y: 2 + Math.random() * Math.max(0, 96 - hp), rot: from.rot + (Math.random() - 0.5) * 20 };
      if (Math.hypot(to.x - from.x, to.y - from.y) > 25) break;
    }
    showMark({ ...from, id: performance.now() });
    if (still()) return commit(to);
    const dx = ((to.x - from.x) / 100) * P.clientWidth;
    const dy = ((to.y - from.y) / 100) * P.clientHeight;
    b.style.zIndex = "30";
    b.style.willChange = "translate, rotate, scale";
    const ok =
      (await run(520, (t) => {
        const e = ease.io(t);
        setPeel(CAP * L * e, e);
        b.style.scale = String(1 + 0.05 * e);
      })) &&
      (await run(650, (t) => {
        const e = ease.io(t);
        b.style.translate = `${dx * e}px ${dy * e - Math.sin(Math.PI * e) * 36}px`;
        b.style.rotate = `${mix(from.rot, to.rot, e)}deg`;
      })) &&
      (await run(480, (t) => {
        const e = ease.out(t);
        setPeel(CAP * L * (1 - e), 1 - e);
        b.style.scale = String(1.05 - 0.05 * e);
      }));
    if (ok) commit(to);
  };

  const vars = { "--src": `url("${src}")`, width, aspectRatio: ratio } as CSSProperties;

  return (
    <>
      {mark && (
        <span
          key={mark.id}
          className="stk__mark"
          aria-hidden="true"
          style={{ ...vars, left: `${mark.x}%`, top: `${mark.y}%`, rotate: `${mark.rot}deg` }}
        >
          <span className="stk__mark-fill" />
        </span>
      )}
      <button
        ref={body}
        type="button"
        className="stk is-flat"
        aria-label={`${label}. Drag to peel it off and stick it somewhere else, or press Enter to move it`}
        style={vars}
        onClick={(e) => e.detail === 0 && void autoPeel()}
        onPointerDown={downWithMark}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerEnter={hoverIn}
        onPointerLeave={hoverOut}
      >
        <span className="stk__stuck" ref={stuck}>
          <img
            src={src}
            alt=""
            draggable={false}
            decoding="async"
            onLoad={(e) => {
              const i = e.currentTarget;
              if (i.naturalWidth) setRatio(i.naturalWidth / i.naturalHeight);
            }}
          />
          <span className="stk__crease">
            <span className="stk__crease-g" ref={creaseG} />
          </span>
        </span>
        <span className="stk__lift">
          <span className="stk__flap" ref={flap}>
            <span className="stk__flap-g" ref={flapG} />
          </span>
        </span>
      </button>
    </>
  );
}