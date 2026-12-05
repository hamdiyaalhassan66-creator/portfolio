import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { PROJECTS, srcSet, type Project } from "./projects";
import "./Cascade.css";

const RATIO = 0.75; // card width / height, 3:4 portrait like the Strip cards
const CARD_H = 0.46; // focus card height as a share of the stage height
const TILT = 68; // deg, how far unfocused cards lean back
const GAP = 0.4; // distance from the focus card to its neighbours, in card heights
const STEP = 0.055; // thickness of the first visible strip, in card heights
const R_DOWN = 1.22; // each strip below the focus is this much thicker than the one before
const R_UP = 0.86; // each strip above is this much thinner
const SCALE = 0.08; // each step down grows a card 8%, each step up shrinks it 8%
const DEPTH = 8; // how many cards show on each side
const LN_DOWN = Math.log(R_DOWN);
const LN_UP = Math.log(R_UP);
const PX_PER_CARD = 320; // wheel travel per project
const DRAG_PER_CARD = 150; // drag travel per project
const SIZES = "(max-width: 700px) 70vw, (max-width: 1024px) 50vw, 30vw";

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
const ease = (t: number) => t * t * (3 - 2 * t);
const shot = (p: Project) => p.thumbnail ?? p.images[0]; // same 3:4 image the Strip uses

export default function Cascade() {
  const n = PROJECTS.length;
  const [cur, setCur] = useState(0);
  const [hover, setHover] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const cards = useRef<(HTMLElement | null)[]>([]);
  const dot = useRef<HTMLDivElement>(null);
  const go = useRef<(i: number) => void>(() => {});

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    let p = 0; // where the stack is now (float)
    let target = 0; // where it is heading
    let intro = still ? 1 : 0;
    let t0 = 0;
    let raf = 0;
    let snapT = 0;
    let W = 0;
    let H = 0;
    let ch = 0;
    let lastIdx = 0;
    let mx = 0;
    let my = 0;
    let cx = 0;
    let cy = 0;
    let cs = 0;
    let seen = false;
    let over = false;
    let down = false;
    let y0 = 0;
    let p0 = 0;
    let moved = 0;

    const draw = () => {
      const f0 = ease(intro);
      const mid = H * 0.42 + (1 - f0) * ch * 0.6; // the stack rises into place during the intro
      for (let i = 0; i < n; i++) {
        const c = cards.current[i];
        if (!c) continue;
        const d = i - p;
        const a = Math.abs(d);
        const o = clamp(DEPTH + 0.2 - a, 0, 1);
        if (o <= 0) {
          if (c.style.visibility !== "hidden") c.style.visibility = "hidden";
          continue;
        }
        const s = Math.sign(d);
        const near = ease(Math.min(a, 1)); // 0 on the focus card, 1 one step away
        const flat = (1 - near) * f0; // 1 = facing you
        const t = Math.max(a - 1, 0);
        // strips grow thicker going down and thinner going up, so the stack fans out like a real perspective
        const run = s < 0 ? (Math.pow(R_UP, t) - 1) / LN_UP : (Math.pow(R_DOWN, t) - 1) / LN_DOWN;
        const y = s * ch * (GAP * near + STEP * run);
        const sc = Math.pow(1 + SCALE, d); // the taper: smaller above, larger below
        c.style.transform = `translate3d(-50%, ${mid + y - ch / 2}px, 0) rotateX(${TILT * (1 - flat)}deg) scale(${sc})`;
        c.style.opacity = String(o);
        c.style.visibility = "visible";
      }
    };

    const tick = (now: number) => {
      raf = 0;
      if (!t0) t0 = now;
      if (intro < 1) intro = still ? 1 : Math.min((now - t0) / 1300, 1);
      p += (target - p) * (still ? 1 : 0.12);
      if (Math.abs(target - p) < 0.0008) p = target;
      const idx = clamp(Math.round(p), 0, n - 1);
      if (idx !== lastIdx) {
        lastIdx = idx;
        setCur(idx);
      }
      draw();
      const want = over && Math.abs(p - Math.round(p)) < 0.15 ? 1 : 0;
      cx += (mx - cx) * (still ? 1 : 0.2);
      cy += (my - cy) * (still ? 1 : 0.2);
      cs += (want - cs) * (still ? 1 : 0.18);
      if (dot.current) dot.current.style.transform = `translate3d(${cx}px, ${cy}px, 0) translate(-50%, -50%) scale(${cs})`;
      const busy = intro < 1 || p !== target || Math.abs(mx - cx) > 0.3 || Math.abs(my - cy) > 0.3 || Math.abs(want - cs) > 0.01;
      if (busy) raf = requestAnimationFrame(tick);
    };
    const wake = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const set = (v: number) => {
      target = clamp(v, 0, n - 1);
      wake();
    };
    const snap = () => set(Math.round(target));
    go.current = set;

    const measure = () => {
      if (ch && el.clientWidth === W && el.clientHeight === H) return;
      W = el.clientWidth;
      H = el.clientHeight;
      const cw = Math.min(W * 0.6, H * CARD_H * RATIO); // width cap keeps the widest (bottom) card on screen on phones and tablets
      ch = cw / RATIO;
      el.style.setProperty("--cw", `${cw}px`);
      el.style.setProperty("--ch", `${ch}px`);
      draw();
      wake();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const d = clamp(raw * (e.deltaMode === 1 ? 30 : 1), -100, 100);
      set(target + d / PX_PER_CARD);
      clearTimeout(snapT);
      snapT = window.setTimeout(snap, 140); // settle on the nearest project when the gesture ends
    };
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      down = true;
      y0 = e.clientY;
      p0 = target;
      moved = 0;
    };
    const onDrag = (e: PointerEvent) => {
      if (!down) return;
      const dy = e.clientY - y0;
      moved = Math.max(moved, Math.abs(dy));
      if (moved > 6) set(p0 - dy / DRAG_PER_CARD);
    };
    const onUp = () => {
      if (!down) return;
      down = false;
      if (moved > 6) snap();
    };
    const onClick = (e: MouseEvent) => {
      if (moved > 8) {
        e.preventDefault(); // a drag shouldn't open the project
        e.stopPropagation();
      }
      moved = 0;
    };
    const onHover = (e: PointerEvent) => {
      if (!fine || e.pointerType !== "mouse") return;
      const r = el.getBoundingClientRect();
      mx = e.clientX - r.left;
      my = e.clientY - r.top;
      if (!seen) {
        cx = mx;
        cy = my;
        seen = true;
      }
      over = !!(e.target as Element).closest('[data-hit="active"]');
      wake();
    };
    const onLeave = () => {
      over = false;
      wake();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const r = Math.round(target);
      if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === "PageDown") set(r + 1);
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "PageUp") set(r - 1);
      else if (e.key === "Home") set(0);
      else if (e.key === "End") set(n - 1);
    };
    const noGhost = (e: Event) => e.preventDefault();

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onHover);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("click", onClick, true);
    el.addEventListener("dragstart", noGhost);
    window.addEventListener("pointermove", onDrag);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    window.addEventListener("keydown", onKey);
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onHover);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("click", onClick, true);
      el.removeEventListener("dragstart", noGhost);
      window.removeEventListener("pointermove", onDrag);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      window.removeEventListener("keydown", onKey);
      cancelAnimationFrame(raf);
      clearTimeout(snapT);
    };
  }, [n]);

  const it = PROJECTS[cur];

  return (
    <div className="cascade" ref={root} role="region" aria-roledescription="carousel" aria-label="Projects">
      {PROJECTS.map((p, i) => {
        const src = shot(p);
        const on = i === cur;
        return (
          <article
            key={p.id}
            className="cascade__card"
            style={{ zIndex: i }}
            ref={(e) => {
              cards.current[i] = e;
            }}
            onPointerEnter={(e) => e.pointerType === "mouse" && setHover(true)}
            onPointerLeave={() => setHover(false)}
          >
            <div className="cascade__face">
              {src && (
                <picture>
                  <source type="image/avif" srcSet={srcSet(src, "avif")} sizes={SIZES} />
                  <source type="image/webp" srcSet={srcSet(src, "webp")} sizes={SIZES} />
                  <img src={src} alt="" loading={Math.abs(i - cur) < 4 ? "eager" : "lazy"} decoding="async" draggable={false} />
                </picture>
              )}
              {on && hover && p.video && <video className="cascade__video" src={p.video} autoPlay muted loop playsInline />}
              {on ? (
                <Link to={`/works/${p.id}`} className="cascade__hit" data-hit="active" aria-label={`Open ${p.name}`} draggable={false} />
              ) : (
                <button
                  type="button"
                  className="cascade__hit"
                  aria-label={`Show ${p.name}`}
                  tabIndex={Math.abs(i - cur) <= 1 ? 0 : -1}
                  onClick={() => go.current(i)}
                />
              )}
            </div>
          </article>
        );
      })}

      <div className="cascade__side cascade__side--l" aria-live="polite">
        {(it.deliverables || it.industry) && <span className="cascade__cat">{it.deliverables || it.industry}</span>}
        <h2 className="cascade__name">
          <span key={it.id}>{it.name}</span>
        </h2>
      </div>
      <div className="cascade__side cascade__side--r">
      <span className="cascade__cat">{n} projects</span>
      </div>

      <div className="cascade__cursor" ref={dot} aria-hidden="true">
        <span>View<br />project</span>
      </div>

      {/* plain links for crawlers and screen readers; the cards only link while they are in front */}
      <ul className="cascade__all" aria-label="All projects">
        {PROJECTS.map((p) => (
          <li key={p.id}>
            <Link to={`/works/${p.id}`} tabIndex={-1}>{p.name}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}